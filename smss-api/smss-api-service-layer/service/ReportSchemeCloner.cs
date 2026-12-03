using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>What one scheme copy made, and what it left out.</summary>
    public sealed record SchemeCopy(long SchemeId, List<string> Warnings, int Classes, int ClassesTaken, int Terms, int Exams, int Subjects, int SubjectsNotMapped);

    /// <summary>
    /// The one way a report scheme is copied (the "clone" action and the year copy both use it). It opens NO transaction: the caller owns it.
    /// Classes already in another scheme of the target year are left out, as are subjects the class no longer has there. Exam dates are never copied.
    /// </summary>
    public static class ReportSchemeCloner
    {
        /// <param name="onlyClassIds">When given, only these of the source's classes are considered (the year copy passes the classes the target year offers).</param>
        public static async Task<SchemeCopy> CopyAsync(IReportSetupRepository repo, string schoolId, long? userId, int activeId, SchemeGraph src, TbAcademicYears srcYear, TbAcademicYears year,
            string name, CancellationToken ct, IReadOnlyCollection<long>? onlyClassIds = null)
        {
            var sameYear = year.AcademicYearId == srcYear.AcademicYearId;
            var warnings = new List<string>();
            var classIds = new List<long>();
            var takenCount = 0;
            if (sameYear) warnings.Add("The copy has no classes: a class can be in only one scheme per academic year. Choose its classes next.");
            else
            {
                var conflicts = await repo.ClassConflictsAsync(schoolId, year.AcademicYearId, src.Classes.Select(c => c.ClassId).ToList(), null, activeId, ct);
                var taken = conflicts.Select(c => c.ClassId).ToHashSet();
                takenCount = taken.Count;
                classIds = src.Classes.Select(c => c.ClassId).Where(c => !taken.Contains(c) && (onlyClassIds == null || onlyClassIds.Contains(c))).ToList();
                if (taken.Count > 0) warnings.Add($"{taken.Count} class(es) were not copied because they already belong to another scheme in {year.YearName}.");
            }
            var yearShift = year.StartDate.Year - srcYear.StartDate.Year;   // whole calendar years, so 31 March stays 31 March (a leap year would move it by a day)
            DateOnly Move(DateOnly d) { var m = sameYear ? d : d.AddYears(yearShift); return m < year.StartDate ? year.StartDate : m > year.EndDate ? year.EndDate : m; }

            var mapped = (await repo.MappedSubjectsAsync(schoolId, year.AcademicYearId, classIds, activeId, ct)).Select(m => (m.ClassId, m.SubjectId)).ToHashSet();
            var now = DateTime.UtcNow;
            var scheme = new TbReportScheme
            {
                SchoolId = schoolId, AcademicYearId = year.AcademicYearId, SchemeName = name, EvaluationMode = src.Scheme.EvaluationMode, GradeScaleId = src.Scheme.GradeScaleId, YearCombine = src.Scheme.YearCombine,
                SubjectPassPercent = src.Scheme.SubjectPassPercent, OverallPassPercent = src.Scheme.OverallPassPercent, ShowRank = src.Scheme.ShowRank, RankScope = src.Scheme.RankScope,
                AttendanceSource = src.Scheme.AttendanceSource, PercentageRounding = src.Scheme.PercentageRounding, TemplateKey = src.Scheme.TemplateKey, StatusId = activeId,
                CreatedBy = userId, UpdatedBy = userId, CreatedAt = now, UpdatedAt = now
            };
            repo.Add(scheme);
            await repo.SaveChangesAsync(ct);
            var sid = scheme.SchemeId;
            repo.AddRange(classIds.Select(c => (object)new TbReportSchemeClass { SchemeId = sid, SchoolId = schoolId, AcademicYearId = year.AcademicYearId, ClassId = c, CreatedAt = now }));

            var termMap = new Dictionary<long, TbReportTerm>();
            foreach (var t in src.Terms) termMap[t.TermId] = new TbReportTerm { SchemeId = sid, SchoolId = schoolId, TermName = t.TermName, Sequence = t.Sequence, StartDate = Move(t.StartDate), EndDate = Move(t.EndDate), YearWeight = t.YearWeight };
            repo.AddRange(termMap.Values);
            await repo.SaveChangesAsync(ct);
            var examMap = new Dictionary<long, TbReportExam>();
            foreach (var e in src.Exams) examMap[e.ExamId] = new TbReportExam { TermId = termMap[e.TermId].TermId, SchemeId = sid, SchoolId = schoolId, ExamName = e.ExamName, Sequence = e.Sequence, DefaultMaxMarks = e.DefaultMaxMarks, WeightPoints = e.WeightPoints };
            repo.AddRange(examMap.Values);

            var subjectMap = new Dictionary<long, TbReportSchemeSubject>();
            var skipped = 0;
            foreach (var s in src.Subjects.Where(s => classIds.Contains(s.ClassId)))
            {
                if (!mapped.Contains((s.ClassId, s.SubjectId))) { skipped++; continue; }
                subjectMap[s.SchemeSubjectId] = new TbReportSchemeSubject { SchemeId = sid, SchoolId = schoolId, ClassId = s.ClassId, SubjectId = s.SubjectId, DisplayOrder = s.DisplayOrder, LabelOverride = s.LabelOverride, IncludeInTotal = s.IncludeInTotal };
            }
            if (skipped > 0) warnings.Add($"{skipped} subject(s) were not copied because they are no longer taught in their class (Class-Subject Mapping).");
            repo.AddRange(subjectMap.Values);
            await repo.SaveChangesAsync(ct);

            repo.AddRange(src.Cells.Where(c => subjectMap.ContainsKey(c.SchemeSubjectId)).Select(c => (object)new TbReportExamSubject
            {
                ExamId = examMap[c.ExamId].ExamId, SchemeId = sid, SchoolId = schoolId, SchemeSubjectId = subjectMap[c.SchemeSubjectId].SchemeSubjectId, ClassId = c.ClassId, MaxMarks = c.MaxMarks, WeightPoints = c.WeightPoints, EntryMode = c.EntryMode
            }));
            repo.AddRange(src.Skills.Where(k => subjectMap.ContainsKey(k.SchemeSubjectId)).Select(k => (object)new TbReportSubjectSkill { SchemeSubjectId = subjectMap[k.SchemeSubjectId].SchemeSubjectId, SchemeId = sid, SchoolId = schoolId, SkillName = k.SkillName, Sequence = k.Sequence }));
            // exam dates are NOT copied: they belong to the year being planned
            await repo.SaveChangesAsync(ct);
            return new SchemeCopy(sid, warnings, classIds.Count, takenCount, termMap.Count, examMap.Count, subjectMap.Count, skipped);
        }
    }
}
