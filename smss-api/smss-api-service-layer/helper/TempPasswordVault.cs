using System.Security.Cryptography;
using System.Text;

namespace smss_api_service_layer.helper
{
    /// <summary>
    /// Reversible protection for the TEMPORARY password only (so the Staff Login screen can show it again until the person sets their own).
    /// AES-256-GCM, key from config <c>TempPasswords:EncryptionKey</c> (base64, 32 bytes). With no valid key the vault is OFF: nothing is stored
    /// and nothing can be shown, so the feature fails closed. Real passwords are never passed here; they stay hashed.
    /// </summary>
    public static class TempPasswordVault
    {
        private static byte[]? _key;

        public static bool Enabled => _key != null;

        /// <summary>Called once at startup. A missing or malformed key leaves the vault off.</summary>
        public static void Configure(string? base64Key)
        {
            try
            {
                var k = string.IsNullOrWhiteSpace(base64Key) ? null : Convert.FromBase64String(base64Key.Trim());
                _key = k is { Length: 32 } ? k : null;
            }
            catch (FormatException) { _key = null; }
        }

        /// <summary>Encrypts, or returns null when the vault is off.</summary>
        public static string? Protect(string plain)
        {
            if (_key == null) return null;
            var nonce = RandomNumberGenerator.GetBytes(12);
            var data = Encoding.UTF8.GetBytes(plain);
            var cipher = new byte[data.Length];
            var tag = new byte[16];
            using var aes = new AesGcm(_key, 16);
            aes.Encrypt(nonce, data, cipher, tag);
            return Convert.ToBase64String(nonce.Concat(tag).Concat(cipher).ToArray());
        }

        /// <summary>Decrypts, or returns null when the vault is off or the value can't be read (wrong key, damaged).</summary>
        public static string? Reveal(string? stored)
        {
            if (_key == null || string.IsNullOrEmpty(stored)) return null;
            try
            {
                var all = Convert.FromBase64String(stored);
                if (all.Length < 28) return null;
                var plain = new byte[all.Length - 28];
                using var aes = new AesGcm(_key, 16);
                aes.Decrypt(all.AsSpan(0, 12), all.AsSpan(28), all.AsSpan(12, 16), plain);
                return Encoding.UTF8.GetString(plain);
            }
            catch (Exception ex) when (ex is CryptographicException or FormatException) { return null; }
        }
    }
}
