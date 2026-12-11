using System.Diagnostics;
using System.Text.RegularExpressions;
using Npgsql;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Docs/smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql, run through psql against a THROWAWAY clone of the scratch template
    /// (never the real database: [DbFact] needs SMSS_TEST_PG on a scratch server, and port 5432 is refused). Needs psql (PATH or
    /// C:\Program Files\PostgreSQL\*\bin). Every test seeds two schools with a row in every tenant table first (PurgeSeed.sql).
    /// </summary>
    public class PurgeAllSchoolsTests
    {
        private const string Protected = "SUAD0000001";   // the Super Admin's own school row: kept by design
        private static readonly string[] Seeded = { TaxDb.SchoolA, TaxDb.SchoolB };

        // ---------------------------------------------------------------- helpers
        private static string Root()
        {
            var d = new DirectoryInfo(AppContext.BaseDirectory);
            while (d != null && !File.Exists(Path.Combine(d.FullName, "Docs", "smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql"))) d = d.Parent;
            return d?.FullName ?? throw new InvalidOperationException("repository root not found");
        }

        private static string Psql()
        {
            var exe = OperatingSystem.IsWindows() ? "psql.exe" : "psql";
            foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator))
                if (dir.Length > 0 && File.Exists(Path.Combine(dir, exe))) return Path.Combine(dir, exe);
            foreach (var pattern in new[] { @"C:\Program Files\PostgreSQL", "/usr/lib/postgresql" })
                if (Directory.Exists(pattern))
                    foreach (var v in Directory.GetDirectories(pattern).OrderByDescending(x => x))
                        if (File.Exists(Path.Combine(v, "bin", exe))) return Path.Combine(v, "bin", exe);
            throw new InvalidOperationException("psql not found: the purge tests run the real script through psql.");
        }

        private static (int Exit, string Output) Run(TaxDb db, params string[] vars)
        {
            var b = new NpgsqlConnectionStringBuilder(db.Conn);
            var psi = new ProcessStartInfo(Psql()) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
            foreach (var a in new[] { "-X", "-h", b.Host!, "-p", b.Port.ToString(), "-U", b.Username!, "-d", b.Database!, "-v", "ON_ERROR_STOP=1" }) psi.ArgumentList.Add(a);
            foreach (var v in vars) { psi.ArgumentList.Add("-v"); psi.ArgumentList.Add(v); }
            psi.ArgumentList.Add("-f"); psi.ArgumentList.Add(Path.Combine(Root(), "Docs", "smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql"));
            if (!string.IsNullOrEmpty(b.Password)) psi.Environment["PGPASSWORD"] = b.Password;
            using var p = Process.Start(psi)!;
            var err = p.StandardError.ReadToEndAsync();
            var o = p.StandardOutput.ReadToEnd();
            if (!p.WaitForExit(300_000)) { p.Kill(true); throw new TimeoutException("psql did not finish"); }
            return (p.ExitCode, o + err.Result);
        }

        private static (int, string) Real(TaxDb db, params string[] extra) =>
            Run(db, new[] { "execute=on", "confirm_db=" + new NpgsqlConnectionStringBuilder(db.Conn).Database, "backup_file=test-backup.dump" }.Concat(extra).ToArray());

        private static TaxDb Seeded2()
        {
            var db = new TaxDb();
            db.Exec(File.ReadAllText(Path.Combine(Root(), "smss-api", "smss-api-tests", "PurgeSeed.sql")));
            var failed = db.Scalar<string>($"select public.zz_purge_seed(array['{Seeded[0]}','{Seeded[1]}'])");
            Assert.True(string.IsNullOrEmpty(failed), "the seeder could not fill:\n" + failed);
            return db;
        }

        /// <summary>table -> (row count, md5 of the rows' text) for every public table, plus every user trigger's enabled state.</summary>
        private static Dictionary<string, string> Fingerprint(TaxDb db)
        {
            var sql = db.Scalar<string>(@"select string_agg(format('select %L as t, count(*)::text || '':'' || md5(coalesce(string_agg(x::text, '','' order by x::text), '''')) as f from public.%I x', tablename, tablename), ' union all ')
                                          from pg_tables where schemaname = 'public'");
            sql += @" union all select 'trigger:' || c.relname || '.' || t.tgname, t.tgenabled::text from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal";
            var d = new Dictionary<string, string>();
            using var c = new NpgsqlConnection(db.Conn); c.Open();
            using var cmd = new NpgsqlCommand(sql, c) { CommandTimeout = 300 };
            using var r = cmd.ExecuteReader();
            while (r.Read()) d[r.GetString(0)] = r.GetString(1);
            return d;
        }

        private static long Count(Dictionary<string, string> fp, string table) => long.Parse(fp[table].Split(':')[0]);
        private static bool IsLut(string t) => t.StartsWith("lut_");

        // ---------------------------------------------------------------- tests
        [DbFact]
        public void DryRun_reports_the_counts_and_changes_nothing()
        {
            using var db = Seeded2();
            var before = Fingerprint(db);
            var (exit, o) = Run(db);   // no flag: dry run
            Assert.Equal(0, exit);
            Assert.Contains("DRY RUN", o);
            Assert.Contains("SCHOOLS THAT WOULD BE DELETED", o);
            foreach (var code in new[] { "GHS-RKE-2026", "12345678912", "LAS-DDN-2026" }) Assert.Contains(code, o);
            // the reported "would delete" equals the real number of rows, table by table (spot check on tables of three kinds)
            foreach (var t in new[] { "tb_students", "tb_report_marks", "tb_student_guardians", "tb_inv_stock_movements" })
            {
                var m = Regex.Match(o, @"public\." + t + @"\s*\|\s*\w+\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)");
                Assert.True(m.Success, t + " missing from the report");
                Assert.Equal(Count(before, t), long.Parse(m.Groups[1].Value));
                Assert.Equal(Count(before, t), long.Parse(m.Groups[2].Value));   // every school row of these tables goes
                Assert.Equal(0, long.Parse(m.Groups[3].Value));
            }
            Assert.Contains("GUARD TRIGGER", o);
            Assert.Equal(before, Fingerprint(db));   // not one row of any table changed, no trigger state changed
        }

        [DbFact]
        public void Real_run_refuses_a_wrong_database_name_and_a_missing_backup()
        {
            using var db = Seeded2();
            var before = Fingerprint(db);
            var (e1, o1) = Run(db, "execute=on", "confirm_db=some_other_db", "backup_file=x.dump", "guard_bypass=on");
            Assert.NotEqual(0, e1); Assert.Contains("typed database name does not match", o1);
            var (e2, o2) = Run(db, "execute=on", "confirm_db=" + new NpgsqlConnectionStringBuilder(db.Conn).Database, "guard_bypass=on");
            Assert.NotEqual(0, e2); Assert.Contains("needs the path of the backup", o2);
            Assert.Equal(before, Fingerprint(db));
        }

        [DbFact]
        public void Append_only_guard_tables_stop_a_real_run_unless_the_bypass_is_asked_for()
        {
            using var db = Seeded2();
            var before = Fingerprint(db);
            var (exit, o) = Real(db);
            Assert.NotEqual(0, exit);
            Assert.Contains("append-only guard", o);
            Assert.Contains("tb_report_audit", o);
            Assert.Equal(before, Fingerprint(db));
        }

        [DbFact]
        public void Full_run_empties_every_tenant_table_keeps_the_rest_and_a_second_run_does_nothing()
        {
            using var db = Seeded2();
            var before = Fingerprint(db);
            var superAdminBefore = db.Scalar<string>("select md5(u::text) from public.tb_users u join public.tb_user_roles r using (user_id) join public.lut_roles ro using (role_id) where ro.role_name = 'Super Admin'");
            var superTokens = db.Scalar<long>("select count(*) from public.tb_refresh_tokens t join public.tb_user_roles r using (user_id) join public.lut_roles ro using (role_id) where ro.role_name = 'Super Admin'");
            var protectedSchoolRows = db.Scalar<long>($"select count(*) from public.tb_school_whatsapp_senders where school_id = '{Protected}'");
            Assert.True(Count(before, "tb_students") > 0);

            var (exit, o) = Real(db, "guard_bypass=on", "reset_seq=on");
            Assert.True(exit == 0, o);
            Assert.Contains("COMMITTED", o);
            var after = Fingerprint(db);

            // (a) every tenant table is empty: every table with a school_id column, and every other non-lookup table, apart from what is kept by design
            var platform = new HashSet<string> { "tb_enquiries", "tb_school_registration_requests", "tb_company_employees", "tb_company_expenses", "tb_company_salary_payments", "tb_subscription_pricing" };
            var kept = new Dictionary<string, long> { ["tb_schools"] = 1, ["tb_users"] = 1, ["tb_user_roles"] = 1, ["tb_refresh_tokens"] = superTokens, ["tb_school_whatsapp_senders"] = protectedSchoolRows };
            var remaining = new List<string>();
            foreach (var t in before.Keys.Where(k => !k.StartsWith("trigger:") && !IsLut(k) && !platform.Contains(k)))
            {
                var expected = kept.TryGetValue(t, out var k2) ? k2 : 0;
                if (Count(after, t) != expected) remaining.Add($"{t}: {Count(after, t)} (expected {expected})");
            }
            Assert.True(remaining.Count == 0, "tables not as expected:\n" + string.Join("\n", remaining));
            Assert.Equal(Protected, db.Scalar<string>("select school_id from public.tb_schools"));

            // (b) lookup tables, platform tables, the Super Admin and every trigger are exactly as before
            foreach (var t in before.Keys.Where(k => k.StartsWith("trigger:") || IsLut(k) || platform.Contains(k))) Assert.Equal(before[t], after[t]);
            Assert.Equal(superAdminBefore, db.Scalar<string>("select md5(u::text) from public.tb_users u join public.tb_user_roles r using (user_id) join public.lut_roles ro using (role_id) where ro.role_name = 'Super Admin'"));

            // identity sequences of emptied tables restarted (never called since), those of tables that kept a row did not
            Assert.Equal(0, db.Scalar<long>("select count(*) from pg_sequences where schemaname = 'public' and sequencename = 'tb_fee_types_fee_type_id_seq' and last_value is not null"));

            AssertGuardsEnabled(db);   // after the COMMITTED run: the four guards are enabled again, nothing else is disabled

            // (c) second run: nothing to delete, nothing changes
            var (exit2, o2) = Real(db, "guard_bypass=on", "reset_seq=on");
            Assert.Equal(0, exit2);
            Assert.Contains("NOTHING TO DELETE", o2);
            Assert.Equal(after, Fingerprint(db));
        }

        [DbFact]
        public void A_forced_error_in_the_middle_of_the_run_rolls_everything_back()
        {
            using var db = Seeded2();
            db.Exec(@"create function public.zz_boom() returns trigger language plpgsql as $$ declare g int; i int; begin
                        select count(*) into g from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal and t.tgenabled = 'D';
                        select count(*) into i from pg_trigger where tgisinternal and tgenabled <> 'O';
                        raise exception 'forced test error guards_disabled=% internal_disabled=%', g, i; end $$;
                      create trigger zz_boom after delete on public.tb_notices for each statement execute function public.zz_boom();");
            var before = Fingerprint(db);
            var (exit, o) = Real(db, "guard_bypass=on");
            Assert.NotEqual(0, exit);
            Assert.Contains("forced test error guards_disabled=4 internal_disabled=0", o);   // mid-run: exactly the four named guards were off, no foreign-key trigger
            Assert.DoesNotContain("COMMITTED", o);
            Assert.Equal(before, Fingerprint(db));   // all rows back, and the guard triggers are enabled again
            AssertGuardsEnabled(db);   // after the ROLLED-BACK run
        }

        private static readonly string[] GuardTriggers =
        {
            "tb_inv_stock_movements.trg_tb_inv_stock_movements_no_change", "tb_report_audit.trg_tb_report_audit_append_only",
            "tb_report_publication_students.trg_tb_rps_immutable", "tb_report_publications.trg_tb_rp_guard",
        };

        private static void AssertGuardsEnabled(TaxDb db)
        {
            foreach (var g in GuardTriggers)
            {
                var (t, trg) = (g.Split('.')[0], g.Split('.')[1]);
                Assert.Equal("O", db.Scalar<string>($"select tgenabled::text from pg_trigger where tgrelid = 'public.{t}'::regclass and tgname = '{trg}'"));
            }
            Assert.Equal(0, db.Scalar<long>("select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and t.tgenabled <> 'O'"));
        }

        [DbFact]
        public void The_bypass_only_ever_touches_the_four_named_guards_and_a_delete_trigger_not_on_the_list_stops_the_run()
        {
            var sql = File.ReadAllText(Path.Combine(Root(), "Docs", "smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql"));
            Assert.DoesNotContain("TRIGGER ALL", sql, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("TRIGGER USER", sql, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("session_replication_role", sql, StringComparison.OrdinalIgnoreCase);
            Assert.Single(System.Text.RegularExpressions.Regex.Matches(sql, @"DISABLE TRIGGER %I"));

            using var db = Seeded2();
            db.Exec(@"create function public.zz_nop() returns trigger language plpgsql as $$ begin return old; end $$;
                      create trigger zz_unlisted before delete on public.tb_notices for each row execute function public.zz_nop();");
            var before = Fingerprint(db);
            var (exit, o) = Real(db, "guard_bypass=on");
            Assert.NotEqual(0, exit);
            Assert.Contains("NOT on the bypass allow-list", o);
            Assert.Contains("zz_unlisted", o);
            Assert.Equal(before, Fingerprint(db));
            AssertGuardsEnabled(db);
        }

        [DbFact]
        public void A_change_to_a_kept_table_is_caught_by_the_verification_and_rolled_back()
        {
            using var db = Seeded2();
            db.Exec(@"create table public.lut_zz_probe (x int); insert into public.lut_zz_probe values (1);
                      create function public.zz_touch() returns trigger language plpgsql as $$ begin delete from public.lut_zz_probe; return null; end $$;
                      create trigger zz_touch after delete on public.tb_notices for each statement execute function public.zz_touch();");
            var before = Fingerprint(db);
            var (exit, o) = Real(db, "guard_bypass=on");
            Assert.NotEqual(0, exit);
            Assert.Contains("VERIFICATION FAILED", o);
            Assert.Contains("lut_zz_probe", o);
            Assert.Equal(before, Fingerprint(db));
        }

        [DbFact]
        public void A_tenant_looking_table_the_script_cannot_classify_stops_it_and_names_the_table()
        {
            foreach (var ddl in new[]
            {
                "create table public.tb_zz_nullable (id int, school_id varchar null)",                                          // nullable school_id: no rule
                "create table public.lut_zz_with_school (id int, school_id varchar not null)",                                  // a lookup table that carries school_id
                "create table public.tb_zz_child (id int, sid varchar null references public.tb_schools (school_id))",         // only a nullable key into a tenant table
            })
            {
                using var db = Seeded2();
                db.Exec(ddl);
                var before = Fingerprint(db);
                var name = Regex.Match(ddl, @"public\.(\w+)").Groups[1].Value;
                foreach (var vars in new[] { Array.Empty<string>(), new[] { "execute=on", "guard_bypass=on", "backup_file=x.dump", "confirm_db=" + new NpgsqlConnectionStringBuilder(db.Conn).Database } })
                {
                    var (exit, o) = Run(db, vars);
                    Assert.NotEqual(0, exit);
                    Assert.Contains("does not know how to handle", o);
                    Assert.Contains(name, o);
                }
                Assert.Equal(before, Fingerprint(db));
            }
        }

        [DbFact]
        public void A_kept_table_that_still_points_at_a_deleted_row_stops_the_run()
        {
            using var db = Seeded2();
            db.Exec(@"create table public.tb_zz_ref (uid bigint not null references public.tb_users (user_id));
                      insert into public.tb_zz_ref select min(user_id) from public.tb_users where school_id = '" + TaxDb.SchoolA + "'");
            var before = Fingerprint(db);
            var (exit, o) = Real(db, "guard_bypass=on");
            Assert.NotEqual(0, exit);
            Assert.Contains("still depend on rows that would be deleted", o);
            Assert.Contains("tb_zz_ref", o);
            Assert.Equal(before, Fingerprint(db));
        }
    }
}
