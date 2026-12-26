using Microsoft.EntityFrameworkCore;
using Xunit;
using smss_api_db_layer.context;

namespace smss_api_tests
{
    /// <summary>
    /// Not a test of the product: writes the schema of the EF model as SQL, for the SMSS_ALERT_MODEL_CONN database
    /// (scripts/build-test-templates.sh). Skipped unless SMSS_WRITE_MODEL_SQL names the file to write. It opens no connection.
    /// </summary>
    public sealed class ModelSchemaScriptFactAttribute : FactAttribute
    {
        public const string Variable = "SMSS_WRITE_MODEL_SQL";
        public ModelSchemaScriptFactAttribute() { if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(Variable))) Skip = $"Set {Variable} to a file path to write the EF model's create script."; }
    }

    public class ModelSchemaScript
    {
        [ModelSchemaScriptFact]
        public void Write()
        {
            var options = new DbContextOptionsBuilder<dbContext>().UseNpgsql("Host=unused;Database=unused").Options;
            using var context = new dbContext(options);
            File.WriteAllText(Environment.GetEnvironmentVariable(ModelSchemaScriptFactAttribute.Variable)!, context.Database.GenerateCreateScript());
        }
    }
}
