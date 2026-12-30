using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Permanent deletion of ONE school (Docs/smss-delete-school-RUN-ME.sql + SchoolDeletionService). Each test builds its own schools on a throwaway
    /// clone, fills EVERY school table for them (PurgeSeed.sql), so it needs no demo data. The main point: the other school is left exactly as it was.
    /// </summary>
    public class SchoolDeletionTests
    {
        private const string Gone = "DELSCH0001", Stays = "KEEPSCH001", Platform = "PLATSCH001";
        private const long SuperAdmin = 900001;
        private const string Password = "Right-Password-1";

        private static string Root()
        {
            var d = new DirectoryInfo(AppContext.BaseDirectory);
            while (d != null && !File.Exists(Path.Combine(d.FullName, "Docs", "smss-delete-school-RUN-ME.sql"))) d = d.Parent;
            return d?.FullName ?? throw new InvalidOperationException("repository root not found");
        }

        private sealed class MapCache : IPartnerSchoolCache { public int Invalidated; public void Invalidate() => Invalidated++; }

        private sealed class World : IDisposable
        {
            public readonly TaxDb Db = new();
            public readonly string Files = Path.Combine(Path.GetTempPath(), "smss-del-" + Guid.NewGuid().ToString("N"));
            public readonly MapCache Map = new();
            private readonly IMemoryCache _cache = new MemoryCache(new MemoryCacheOptions());

            public World()
            {
                Db.Exec(File.ReadAllText(Path.Combine(Root(), "Docs", "smss-delete-school-RUN-ME.sql")));
                Db.Exec(File.ReadAllText(Path.Combine(Root(), "Docs", "smss-student-bus-RUN-ME.sql")));   // a later school table is covered too
                foreach (var (id, code) in new[] { (Platform, "PLATFORM1"), (Gone, "GONE-CODE"), (Stays, "STAYS-CODE") })
                    Db.Exec($"insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('{id}', '{code}', '{id} name', (select sid from lut_status where sname = 'Active' and stype = 'general status'))");
                Db.Exec($@"insert into tb_users (user_id, school_id, user_type, org_user_id, password_hash) overriding system value values
                             ({SuperAdmin}, '{Platform}', 'SuperAdminId', 'ZZSUAD', '{PasswordHelper.Hash(Password)}');
                           insert into tb_users (school_id, user_type, org_user_id) values ('{Gone}', 'School Id', '{Gone}'), ('{Stays}', 'School Id', '{Stays}');
                           insert into tb_user_roles (user_id, role_id) select u.user_id, r.role_id from tb_users u join lut_roles r
                             on r.role_name = case when u.user_id = {SuperAdmin} then 'Super Admin' else 'School Admin' end;");
                // some table rules need TWO different years, sections and guardians of the same school
                foreach (var id in new[] { Gone, Stays })
                    Db.Exec($@"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values
                                 ('{id}', 'seed-a', date '2026-04-01', date '2027-03-31', true, 1), ('{id}', 'seed-b', date '2027-04-01', date '2028-03-31', false, 1);
                               insert into tb_classes (school_id, class_name, sequence_order) values ('{id}', 'seed class', 1);
                               insert into tb_sections (school_id, class_id, section_name) select '{id}', class_id, n from tb_classes, unnest(array['A','B']) n where school_id = '{id}';
                               insert into tb_guardians (school_id, first_name, relationship, mobile_number, status_id) values
                                 ('{id}', 'one', 'Father', '9000000001', 1), ('{id}', 'two', 'Mother', '9000000002', 1);");
                Db.Exec(File.ReadAllText(Path.Combine(Root(), "smss-api", "smss-api-tests", "PurgeSeed.sql")));
                var failed = Db.Scalar<string>($"select public.zz_purge_seed(array['{Gone}','{Stays}'])");
                Assert.True(string.IsNullOrEmpty(failed), "the seeder could not fill:\n" + failed);
                Db.Exec("delete from tb_subscription_payment_allocations; delete from tb_subscription_payments; delete from tb_subscription_payments_legacy;");   // a payment blocks deletion: added back by its own test
                Db.Exec($"insert into tb_school_registration_requests (status, school_name, school_code, academic_start_year, whatsapp_number, contact_type, contact_name, contact_email, contact_mobile, consent_given, request_token_hash, code_attempts, code_sends, created_at, created_school_id) " +
                        $"values ('APPROVED', 'n', 'GONE-CODE', 2026, '1', 't', 'n', 'a@b.example', '1', true, md5('x'), 0, 0, now(), '{Gone}')");
                // the seeder puts ONE row in a table without school_id and picks its parents freely: give each school its own proper read receipt instead
                Db.Exec("delete from tb_notice_reads");
                Db.Exec($"insert into tb_notice_reads (notice_id, user_id, read_at) select n.notice_id, u.user_id, now() from tb_notices n join tb_users u on u.school_id = n.school_id and u.org_user_id = n.school_id where n.school_id in ('{Gone}', '{Stays}')");
                Deactivate(Gone);
                foreach (var store in new[] { "public", "private" })
                    foreach (var code in new[] { "GONE-CODE", "STAYS-CODE" })
                    {
                        Directory.CreateDirectory(Path.Combine(Files, store, code, "logo"));
                        File.WriteAllText(Path.Combine(Files, store, code, "logo", "a.txt"), "x");
                    }
            }

            public void Deactivate(string school) =>
                Db.Exec($"update tb_schools set school_status_id = (select sid from lut_status where sname = 'Inactive' and stype = 'general status') where school_id = '{school}'");

            public SchoolDeletionService Service() => new(new SchoolDeletionRepository(Db.Ctx()),
                new SchoolFolderRemover(Path.Combine(Files, "public"), Path.Combine(Files, "private"), NullLogger<SchoolFolderRemover>.Instance),
                Map, _cache, NullLogger<SchoolDeletionService>.Instance);

            public Task<ApiResponse<SchoolDeletionResultDto>> Delete(string school = Gone, string code = "GONE-CODE", string password = Password) =>
                Service().DeleteAsync(school, new DeleteSchoolRequest { SchoolCode = code, Password = password, Reason = "asked to leave" }, SuperAdmin, default);

            public bool HasFolder(string store, string code) => Directory.Exists(Path.Combine(Files, store, code));

            /// <summary>table -> fingerprint of the rows that do NOT belong to <see cref="Gone"/>, worked out without the function under test.</summary>
            public Dictionary<string, string> Fingerprint()
            {
                var tables = new List<string>();
                using var c = new NpgsqlConnection(Db.Conn); c.Open();
                using (var cmd = new NpgsqlCommand("select tablename from pg_tables where schemaname = 'public' and tablename <> 'tb_school_deletion_log' order by 1", c))
                using (var r = cmd.ExecuteReader())
                    while (r.Read()) tables.Add(r.GetString(0));
                var d = new Dictionary<string, string>();
                foreach (var t in tables)
                {
                    using var cmd = new NpgsqlCommand($"select count(*)::text || ':' || md5(coalesce(string_agg(x::text, ',' order by x::text), '')) from public.\"{t}\" x", c) { CommandTimeout = 300 };
                    d[t] = (string)cmd.ExecuteScalar()!;
                }
                return d;
            }

            public void Dispose()
            {
                Db.Dispose();
                if (Directory.Exists(Files)) Directory.Delete(Files, true);
            }
        }

        /// <summary>Rows of one school in every table that has a school_id column.</summary>
        private static long RowsOf(TaxDb db, string school)
        {
            var sql = db.Scalar<string>($@"select string_agg(format('select count(*) c from public.%I where school_id = %L', table_name, '{school}'), ' union all ')
                                           from information_schema.columns k join pg_tables t on t.tablename = k.table_name and t.schemaname = 'public'
                                           where k.table_schema = 'public' and k.column_name = 'school_id'");
            return db.Scalar<long>($"select sum(c) from ({sql}) q");
        }

        [DbFact]
        public async Task Preview_counts_and_changes_nothing()
        {
            using var w = new World();
            var before = w.Fingerprint();
            var r = await w.Service().GetPreviewAsync(Gone, default);
            Assert.True(r.Status, r.Message);
            Assert.True(r.Data!.CanDelete, string.Join(" ", r.Data.Blockers));
            Assert.Equal("GONE-CODE", r.Data.SchoolCode);
            Assert.True(r.Data.Students > 0 && r.Data.Logins > 0 && r.Data.TotalRows > 50);
            Assert.Equal(before, w.Fingerprint());
        }

        [DbFact]
        public async Task Delete_removes_everything_of_that_school_and_nothing_of_any_other()
        {
            using var w = new World();
            var staysBefore = RowsOf(w.Db, Stays);
            var platformBefore = RowsOf(w.Db, Platform);
            var preview = (await w.Service().GetPreviewAsync(Gone, default)).Data!;
            var totalBefore = w.Fingerprint().Values.Sum(v => long.Parse(v.Split(':')[0]));
            var keptSchoolRows = w.Db.Scalar<string>($"select md5(string_agg(x::text, ',' order by x::text)) from tb_students x where school_id <> '{Gone}'");

            var r = await w.Delete();

            Assert.True(r.Status, r.Message);
            Assert.True(r.Data!.FilesRemoved);
            Assert.Equal(preview.TotalRows + 1, r.Data.RowsDeleted);   // + the registration request
            Assert.Equal(0, RowsOf(w.Db, Gone));
            Assert.Equal(staysBefore, RowsOf(w.Db, Stays));
            Assert.Equal(platformBefore, RowsOf(w.Db, Platform));
            Assert.Equal(keptSchoolRows, w.Db.Scalar<string>("select md5(string_agg(x::text, ',' order by x::text)) from tb_students x"));
            // every row that disappeared is one the function reported: tables without school_id included
            Assert.Equal(totalBefore - r.Data.RowsDeleted, w.Fingerprint().Values.Sum(v => long.Parse(v.Split(':')[0])));
            Assert.Equal(0, w.Db.Scalar<long>($"select count(*) from tb_school_registration_requests where created_school_id = '{Gone}'"));
            Assert.Equal(1, w.Db.Scalar<long>($"select count(*) from tb_school_deletion_log where deleted_school_id = '{Gone}' and files_removed and reason = 'asked to leave' and deleted_by_user_id = {SuperAdmin}"));
            Assert.False(w.HasFolder("public", "GONE-CODE") || w.HasFolder("private", "GONE-CODE"));
            Assert.True(w.HasFolder("public", "STAYS-CODE") && w.HasFolder("private", "STAYS-CODE"));
            Assert.Equal(1, w.Map.Invalidated);
            // the append-only guards still protect every other school
            var ex = Assert.Throws<PostgresException>(() => w.Db.Exec("delete from tb_report_audit"));
            Assert.Contains("append-only", ex.MessageText);
        }

        [DbFact]
        public async Task Refuses_an_active_school_the_platform_school_a_paying_school_and_a_wrong_confirmation()
        {
            using var w = new World();
            w.Deactivate(Platform);
            var before = w.Fingerprint();

            Assert.Equal(409, (await w.Delete(Stays, "STAYS-CODE")).StatusCode);              // Active
            Assert.Equal(409, (await w.Delete(Platform, "PLATFORM1")).StatusCode);            // the Super Admin's own
            Assert.Equal(404, (await w.Delete("NOSUCH", "X")).StatusCode);
            Assert.Equal(400, (await w.Delete(code: "STAYS-CODE")).StatusCode);               // another school's code
            var wrong = await w.Delete(password: "nope");
            Assert.Equal(400, wrong.StatusCode);                                             // never 401
            Assert.Contains("password", wrong.Message);
            Assert.Equal(before, w.Fingerprint());

            // the database refuses by itself too, whoever calls it
            var ex = Assert.Throws<PostgresException>(() => w.Db.Exec($"select smss_delete_school('{Stays}', true, 1, 'direct call')"));
            Assert.Contains("NOT_INACTIVE", ex.MessageText);

            w.Db.Exec($"insert into tb_subscription_payments (school_id, payment_date, amount, payment_mode, status, created_at, updated_at) values ('{Gone}', current_date, 10, 'Cash', 'Active', now(), now())");
            var paid = await w.Delete();
            Assert.Equal(409, paid.StatusCode);
            Assert.Contains("payments", paid.Message);
            Assert.True(w.HasFolder("public", "GONE-CODE"));
        }

        [DbFact]
        public async Task A_row_shared_with_another_school_stops_the_delete()
        {
            using var w = new World();
            // a user of the school being deleted has read ANOTHER school's notice: deleting the user would reach outside the school
            w.Db.Exec($"insert into tb_notice_reads (notice_id, user_id, read_at) select (select min(notice_id) from tb_notices where school_id = '{Stays}'), user_id, now() from tb_users where school_id = '{Gone}' and org_user_id = '{Gone}'");
            var before = w.Fingerprint();
            var r = await w.Delete();
            Assert.Equal(409, r.StatusCode);
            Assert.Equal(before, w.Fingerprint());
        }

        [DbFact]
        public async Task Five_wrong_passwords_lock_the_confirmation()
        {
            using var w = new World();
            for (var i = 0; i < SchoolDeletionService.MaxWrongPasswords; i++) Assert.Equal(400, (await w.Delete(password: "nope")).StatusCode);
            Assert.Equal(429, (await w.Delete()).StatusCode);
            Assert.True(RowsOf(w.Db, Gone) > 0);
        }

        [DbFact]
        public async Task A_failure_part_way_deletes_nothing()
        {
            using var w = new World();
            // a delete that fails late: the school row is the very last one to go
            w.Db.Exec($"create function zz_boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$; create trigger zz_boom before delete on tb_schools for each row execute function zz_boom()");
            var before = w.Fingerprint();
            var r = await w.Delete();
            Assert.Equal(500, r.StatusCode);
            Assert.Equal(before, w.Fingerprint());
            Assert.Equal(0, w.Db.Scalar<long>("select count(*) from tb_school_deletion_log"));
            Assert.True(w.HasFolder("public", "GONE-CODE"));
        }

        [Theory]
        [InlineData("")]
        [InlineData("..")]
        [InlineData(".")]
        [InlineData("a/b")]
        [InlineData("..\\x")]
        [InlineData("CODE.")]
        [InlineData("CODE ")]
        public void The_folder_remover_refuses_an_unsafe_code(string code)
        {
            var root = Path.Combine(Path.GetTempPath(), "smss-del-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(Path.Combine(root, "public", "CODE"));
            try
            {
                var remover = new SchoolFolderRemover(Path.Combine(root, "public"), Path.Combine(root, "private"), NullLogger<SchoolFolderRemover>.Instance);
                Assert.False(remover.Remove(code));
                Assert.True(Directory.Exists(Path.Combine(root, "public", "CODE")));
            }
            finally { Directory.Delete(root, true); }
        }
    }
}
