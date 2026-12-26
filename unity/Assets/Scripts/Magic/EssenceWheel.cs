using System;

namespace MuhurKiran.Magic
{
    /// <summary>
    /// 12'li Büyük Öz Dairesi uyum ve 6 simetrik istisna çifti doğrulama motoru.
    /// - Aynı Öz veya hemen komşu Özler birlikte kullanılabilir.
    /// - Her Özün yalnızca 1 uzak istisna eşi vardır (özel reaksiyon tetikler).
    /// - "Daireyi Kır" lanet anlaşması aktifse tüm kısıtlamalar kalkar.
    /// </summary>
    public static class EssenceWheel
    {
        public const int EssenceCount = 12;

        public static bool AreNeighbors(EssenceType a, EssenceType b)
        {
            if (a == b) return false;
            int diff = Math.Abs((int)a - (int)b);
            return diff == 1 || diff == EssenceCount - 1;
        }

        public static ExceptionReactionType GetExceptionReaction(EssenceType a, EssenceType b)
        {
            int min = Math.Min((int)a, (int)b);
            int max = Math.Max((int)a, (int)b);

            if (min == (int)EssenceType.Fire && max == (int)EssenceType.Frost)
                return ExceptionReactionType.ThermalShock;

            if (min == (int)EssenceType.Light && max == (int)EssenceType.Void)
                return ExceptionReactionType.Eclipse;

            if (min == (int)EssenceType.Blood && max == (int)EssenceType.Time)
                return ExceptionReactionType.TemporalBleed;

            if (min == (int)EssenceType.Stone && max == (int)EssenceType.Water)
                return ExceptionReactionType.QuakeTide;

            if (min == (int)EssenceType.Lightning && max == (int)EssenceType.Bone)
                return ExceptionReactionType.SoulShock;

            if (min == (int)EssenceType.Wind && max == (int)EssenceType.Acid)
                return ExceptionReactionType.PlagueTempest;

            return ExceptionReactionType.None;
        }

        public static bool CanPair(EssenceType a, EssenceType b, bool isWheelBroken = false)
        {
            if (isWheelBroken) return true;
            if (a == b) return true;
            if (AreNeighbors(a, b)) return true;
            return GetExceptionReaction(a, b) != ExceptionReactionType.None;
        }
    }
}
