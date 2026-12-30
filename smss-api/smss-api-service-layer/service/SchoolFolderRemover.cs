using Microsoft.Extensions.Logging;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public class SchoolFolderRemover : ISchoolFolderRemover
    {
        private readonly string[] _roots;
        private readonly ILogger<SchoolFolderRemover> _logger;

        public SchoolFolderRemover(string publicRoot, string privateRoot, ILogger<SchoolFolderRemover> logger)
        {
            _roots = new[] { Path.GetFullPath(publicRoot), Path.GetFullPath(privateRoot) };
            _logger = logger;
        }

        public bool Remove(string schoolCode)
        {
            // Windows drops trailing dots and spaces from a name, so "ABC." would open the folder of "ABC"
            if (!SchoolCodeRules.IsFolderSafe(schoolCode) || schoolCode.EndsWith('.') || schoolCode.EndsWith(' ')) return false;

            var clean = true;
            foreach (var root in _roots)
            {
                try
                {
                    var folder = Path.GetFullPath(Path.Combine(root, schoolCode));
                    // only ever a direct child of the store
                    if (!string.Equals(Path.GetDirectoryName(folder), Path.TrimEndingDirectorySeparator(root), StringComparison.OrdinalIgnoreCase)) return false;
                    if (Directory.Exists(folder)) Directory.Delete(folder, recursive: true);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    clean = false;
                    _logger.LogError(ex, "Could not remove an upload folder of the deleted school code {SchoolCode}", schoolCode);
                }
            }
            return clean;
        }
    }
}
