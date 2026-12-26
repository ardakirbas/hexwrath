using System;
using System.Collections.Generic;
using MuhurKiran.Magic;

namespace MuhurKiran.Core
{
    /// <summary>
    /// Oda-bazlı otomatik kayıt (Suspend & Resume) veri modeli.
    /// Mobilde 55-110+ dakikalık run'ların parça parça oynanabilmesini sağlar.
    /// </summary>
    [Serializable]
    public class RunSaveData
    {
        public int floorIndex = 1;
        public int roomIndex = 0;
        public int loopCount = 0;
        public float playerHealth = 100f;
        public float playerMaxHealth = 100f;
        public int currency = 0;
        public bool isWheelBroken = false;

        public CraftedSpell leftHandSpell = new CraftedSpell(
            EssenceType.Frost,
            SpellFormType.ThinSpear,
            SpellSealType.GravityPull
        );

        public CraftedSpell rightHandSpell = new CraftedSpell(
            EssenceType.Fire,
            SpellFormType.HeavyOrb,
            SpellSealType.HeavyMass
        );

        public List<string> relicIds = new List<string>();
        public List<string> activeCurseIds = new List<string>();
        public long savedAtUnixSeconds = 0;
    }
}
