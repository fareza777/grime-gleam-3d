import { platformBridge } from '../mobile/PlatformBridge';
import { AchievementDef, RelicDef, SaveState, ToolId, UpgradeDef, UpgradeId } from './types';

export const SAVE_KEY = 'f7_grime_gleam_3d_playstore_v1';

export const DAILY_REWARD_AMOUNTS = [75, 125, 180, 250, 340, 450, 650] as const;

export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  {
    id: 'first-gleam',
    title: 'First Gleam',
    description: 'Restore your very first antique relic to 100% spotless shine.',
    rewardCoins: 60,
    target: 1,
    metric: 'contracts',
  },
  {
    id: 'detail-master',
    title: 'Detail Artisan',
    description: 'Clean 15 individual relic parts across any contracts.',
    rewardCoins: 110,
    target: 15,
    metric: 'parts',
  },
  {
    id: 'gear-head',
    title: 'Workshop Engineer',
    description: 'Purchase 5 total workshop upgrades for your restoration rig.',
    rewardCoins: 140,
    target: 5,
    metric: 'upgrades',
  },
  {
    id: 'combo-virtuoso',
    title: 'Flow Virtuoso',
    description: 'Reach a 3.0x continuous cleaning combo streak 5 times.',
    rewardCoins: 120,
    target: 5,
    metric: 'combo3',
  },
  {
    id: 'speed-artisan',
    title: 'Rush Specialist',
    description: 'Beat the clock on a Rush Mode contract for double payout.',
    rewardCoins: 180,
    target: 1,
    metric: 'rush',
  },
  {
    id: 'full-arsenal',
    title: 'Full Arsenal',
    description: 'Unlock all 4 specialized workshop tools.',
    rewardCoins: 220,
    target: 4,
    metric: 'tools',
  },
  {
    id: 'collector-fortune',
    title: 'Master Fund',
    description: 'Earn 2,500 lifetime workshop coins from restoration contracts.',
    rewardCoins: 260,
    target: 2500,
    metric: 'coins',
  },
  {
    id: 'museum-curator',
    title: 'Royal Curator',
    description: 'Restore all 8 unique antique relics across all 3 workshop tiers.',
    rewardCoins: 500,
    target: 8,
    metric: 'relicsUnique',
  },
];

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    id: 'nozzleWidth',
    name: 'Wide Fan Nozzle',
    icon: '📐',
    description: 'Expands spray coverage width so every pass clears more grime.',
    maxLevel: 5,
    baseCost: 85,
    costMultiplier: 1.65,
  },
  {
    id: 'pumpPressure',
    name: 'Hydraulic Pump',
    icon: '⚙️',
    description: 'Boosts PSI stripping power for rapid mud and rust blasting.',
    maxLevel: 5,
    baseCost: 110,
    costMultiplier: 1.7,
  },
  {
    id: 'foamPotency',
    name: 'Active Foam Formula',
    icon: '◎',
    description: 'Dissolves thick rust, moss, and sea crust significantly faster.',
    maxLevel: 5,
    baseCost: 130,
    costMultiplier: 1.65,
  },
  {
    id: 'turboUnlock',
    name: 'Turbo Rotary Lance',
    icon: '🌀',
    description: 'Unlocks Tool #3: spinning high-PSI jet that shreds stubborn rust directly.',
    maxLevel: 1,
    baseCost: 260,
    costMultiplier: 1,
    isToolUnlock: 'turbo',
  },
  {
    id: 'polisherUnlock',
    name: 'Mirror Buffer Wheel',
    icon: '✨',
    description: 'Unlocks Tool #4: buffs clean metal & ceramic for +35% shine auction bonus.',
    maxLevel: 1,
    baseCost: 340,
    costMultiplier: 1,
    isToolUnlock: 'polish',
  },
  {
    id: 'contractBonus',
    name: 'Artisan Reputation',
    icon: '🏆',
    description: 'Attracts wealthier collectors: +20% coin payout per level on all contracts.',
    maxLevel: 5,
    baseCost: 150,
    costMultiplier: 1.75,
  },
];

export const RELIC_DEFS: RelicDef[] = [
  {
    id: 'brass-lantern',
    index: 0,
    name: 'Harbor Brass Lantern',
    tier: 1,
    tierLabel: 'TIER 1 • COURTYARD',
    subtitle: 'Mud & Harbor Soot',
    flavor: 'Recovered from an old lighthouse pier. Its brass frame gleams beneath decades of silt.',
    basePayout: 120,
    rushTimeSec: 75,
    mudIntensity: 0.92,
    rustIntensity: 0.0,
    rustType: 'rust',
  },
  {
    id: 'vintage-kettle',
    index: 1,
    name: 'Enamel Hearth Kettle',
    tier: 1,
    tierLabel: 'TIER 1 • COURTYARD',
    subtitle: 'Soot & Light Surface Rust',
    flavor: 'A crimson-enameled copper kettle coated in hearth ash and light oxidation.',
    basePayout: 175,
    rushTimeSec: 85,
    mudIntensity: 0.85,
    rustIntensity: 0.35,
    rustType: 'rust',
    recommendedToolHint: 'Active Foam (2) melts orange rust fast before rinsing with Water (1)!',
  },
  {
    id: 'terracotta-amphora',
    index: 2,
    name: 'Cobalt Garden Amphora',
    tier: 1,
    tierLabel: 'TIER 1 • COURTYARD',
    subtitle: 'Caked Clay & Garden Moss',
    flavor: 'Hand-glazed cobalt and ivory ceramic buried in a courtyard garden for half a century.',
    basePayout: 230,
    rushTimeSec: 95,
    mudIntensity: 0.88,
    rustIntensity: 0.55,
    rustType: 'moss',
    recommendedToolHint: 'Soak green moss with Active Foam (2), then blast clean with Water Jet!',
  },
  {
    id: 'bronze-cannon',
    index: 3,
    name: 'Maritime Bronze Cannon',
    tier: 2,
    tierLabel: 'TIER 2 • SALVAGE',
    subtitle: 'Seabed Silt & Heavy Rust',
    flavor: 'Hauled up from a coastal shoal. Heavy oak carriage and ringed bronze barrel.',
    basePayout: 320,
    rushTimeSec: 115,
    mudIntensity: 0.9,
    rustIntensity: 0.72,
    rustType: 'rust',
    recommendedToolHint: 'Unlock Turbo Jet (3) in Upgrades or pre-soak with Foam to strip heavy rust!',
  },
  {
    id: 'classic-wheel',
    index: 4,
    name: 'Classic Alloy Wheel',
    tier: 2,
    tierLabel: 'TIER 2 • SALVAGE',
    subtitle: 'Road Tar & Brake Rust',
    flavor: 'A vintage spoked rally wheel caked in hardened bitumen and rusted brake dust.',
    basePayout: 390,
    rushTimeSec: 110,
    mudIntensity: 0.92,
    rustIntensity: 0.78,
    rustType: 'tar',
  },
  {
    id: 'iron-anchor',
    index: 5,
    name: 'Harbor Forged Anchor',
    tier: 2,
    tierLabel: 'TIER 2 • SALVAGE',
    subtitle: 'Deep Silt & Barnacle Moss',
    flavor: 'Forged iron shank and timber stock encrusted with stubborn coastal growth.',
    basePayout: 470,
    rushTimeSec: 120,
    mudIntensity: 0.88,
    rustIntensity: 0.84,
    rustType: 'moss',
  },
  {
    id: 'brass-astrolabe',
    index: 6,
    name: 'Grand Brass Astrolabe',
    tier: 3,
    tierLabel: 'TIER 3 • ROYAL MUSEUM',
    subtitle: 'Century Tarnish & Verdigris',
    flavor: 'A precision astronomical instrument of engraved brass rings on a marble stand.',
    basePayout: 620,
    rushTimeSec: 130,
    mudIntensity: 0.85,
    rustIntensity: 0.88,
    rustType: 'verdigris',
  },
  {
    id: 'steam-locomotive',
    index: 7,
    name: 'Brass Steam Locomotive',
    tier: 3,
    tierLabel: 'TIER 3 • ROYAL MUSEUM',
    subtitle: 'Boiler Scale, Coal & Rust',
    flavor: 'A museum-grade scale locomotive model with riveted brass boiler and spoked drive wheels.',
    basePayout: 850,
    rushTimeSec: 150,
    mudIntensity: 0.94,
    rustIntensity: 0.92,
    rustType: 'rust',
  },
];

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultSave(): SaveState {
  return {
    version: 2,
    coins: 0,
    totalEarned: 0,
    contractsCompleted: 0,
    partsCleanedTotal: 0,
    rushClearedTotal: 0,
    combo3Count: 0,
    currentRelicIndex: 0,
    adsRemoved: false,
    appOnboardingDone: false,
    onboardingDone: false,
    unlockedTools: {
      water: true,
      foam: false,
      turbo: false,
      polish: false,
    },
    upgrades: {
      nozzleWidth: 0,
      pumpPressure: 0,
      foamPotency: 0,
      turboUnlock: 0,
      polisherUnlock: 0,
      contractBonus: 0,
    },
    records: {},
    achievements: {},
    dailyRewards: {
      lastClaimDate: null,
      streakDay: 0,
    },
    lastActiveTimestamp: Date.now(),
    settings: {
      volume: 0.8,
      muted: false,
      theme: 'light', // F7 Developer Standard: Default Light Mode with Theme Settings
      quality: 'balanced', // Mobile-optimized smooth 60 FPS default
    },
  };
}

export class SaveManager {
  public state: SaveState;

  constructor() {
    this.state = this.load();
  }

  public load(): SaveState {
    const raw = platformBridge.loadData(SAVE_KEY);
    return this.parseRaw(raw);
  }

  public async hydrateNative(): Promise<void> {
    const raw = await platformBridge.hydrateFromNativeStorage(SAVE_KEY);
    if (raw) {
      this.state = this.parseRaw(raw);
    }
  }

  private parseRaw(raw: string | null): SaveState {
    const base = createDefaultSave();
    if (!raw) return base;
    try {
      const parsed = JSON.parse(raw) as Partial<SaveState>;
      return {
        ...base,
        ...parsed,
        unlockedTools: { ...base.unlockedTools, ...(parsed.unlockedTools ?? {}) },
        upgrades: { ...base.upgrades, ...(parsed.upgrades ?? {}) },
        records: { ...(parsed.records ?? {}) },
        achievements: { ...(parsed.achievements ?? {}) },
        dailyRewards: { ...base.dailyRewards, ...(parsed.dailyRewards ?? {}) },
        settings: { ...base.settings, ...(parsed.settings ?? {}) },
      };
    } catch {
      return base;
    }
  }

  public save(): void {
    this.state.lastActiveTimestamp = Date.now();
    platformBridge.saveData(SAVE_KEY, JSON.stringify(this.state));
  }

  public reset(): void {
    const keepAdsRemoved = this.state.adsRemoved;
    platformBridge.removeData(SAVE_KEY);
    this.state = createDefaultSave();
    this.state.adsRemoved = keepAdsRemoved; // Never wipe a paid IAP entitlement on progress reset!
    this.state.appOnboardingDone = true;
    this.save();
  }

  public getUpgradeCost(id: UpgradeId): number {
    const def = UPGRADE_DEFS.find((u) => u.id === id)!;
    const lvl = this.state.upgrades[id] ?? 0;
    return Math.round(def.baseCost * Math.pow(def.costMultiplier, lvl));
  }

  public canAffordAnyUpgrade(): boolean {
    return UPGRADE_DEFS.some((def) => {
      const lvl = this.state.upgrades[def.id] ?? 0;
      if (lvl >= def.maxLevel) return false;
      return this.state.coins >= this.getUpgradeCost(def.id);
    });
  }

  public buyUpgrade(id: UpgradeId): boolean {
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return false;
    const lvl = this.state.upgrades[id] ?? 0;
    if (lvl >= def.maxLevel) return false;
    const cost = this.getUpgradeCost(id);
    if (this.state.coins < cost) return false;

    this.state.coins -= cost;
    this.state.upgrades[id] = lvl + 1;
    if (def.isToolUnlock) {
      this.state.unlockedTools[def.isToolUnlock] = true;
    }
    this.evaluateAchievements();
    this.save();
    return true;
  }

  public isRelicUnlocked(index: number): boolean {
    if (index === 0) return true;
    const prev = RELIC_DEFS[index - 1];
    return Boolean(this.state.records[prev.id]?.completed);
  }

  public unlockTool(tool: ToolId): void {
    if (!this.state.unlockedTools[tool]) {
      this.state.unlockedTools[tool] = true;
      this.evaluateAchievements();
      this.save();
    }
  }

  // Daily Rewards Logic
  public canClaimDailyReward(): boolean {
    return this.state.dailyRewards.lastClaimDate !== getTodayKey();
  }

  public getCurrentDailyRewardIndex(): number {
    return this.state.dailyRewards.streakDay % DAILY_REWARD_AMOUNTS.length;
  }

  public claimDailyReward(multiplier = 1): number {
    if (!this.canClaimDailyReward()) return 0;
    const idx = this.getCurrentDailyRewardIndex();
    const reward = DAILY_REWARD_AMOUNTS[idx] * multiplier;
    this.state.coins += reward;
    this.state.totalEarned += reward;
    this.state.dailyRewards.lastClaimDate = getTodayKey();
    this.state.dailyRewards.streakDay = (idx + 1) % DAILY_REWARD_AMOUNTS.length;
    this.evaluateAchievements();
    this.save();
    return reward;
  }

  // Offline Rewards Logic (Restored gallery relics generate passive donations while away!)
  public computeOfflineReward(): { coins: number; minutesAway: number } {
    const restoredCount = Object.values(this.state.records).filter((r) => r.completed).length;
    if (restoredCount === 0) return { coins: 0, minutesAway: 0 };

    const elapsedMs = Math.max(0, Date.now() - (this.state.lastActiveTimestamp || Date.now()));
    const minutesAway = Math.floor(elapsedMs / 60_000);
    if (minutesAway < 5) return { coins: 0, minutesAway: 0 };

    const cappedMin = Math.min(24 * 60, minutesAway);
    const ratePerMin = 0.65 * restoredCount * this.getPayoutMultiplier();
    const coins = Math.max(15, Math.round(cappedMin * ratePerMin));
    return { coins, minutesAway: cappedMin };
  }

  // Achievements Evaluation
  public getAchievementProgress(def: AchievementDef): number {
    switch (def.metric) {
      case 'contracts':
        return this.state.contractsCompleted;
      case 'parts':
        return this.state.partsCleanedTotal;
      case 'upgrades':
        return Object.values(this.state.upgrades).reduce((a, b) => a + b, 0);
      case 'rush':
        return this.state.rushClearedTotal;
      case 'combo3':
        return this.state.combo3Count;
      case 'coins':
        return this.state.totalEarned;
      case 'tools':
        return Object.values(this.state.unlockedTools).filter(Boolean).length;
      case 'relicsUnique':
        return Object.values(this.state.records).filter((r) => r.completed).length;
    }
  }

  public evaluateAchievements(): AchievementDef[] {
    const newlyUnlocked: AchievementDef[] = [];
    for (const def of ACHIEVEMENT_DEFS) {
      const existing = this.state.achievements[def.id];
      if (existing?.unlocked) continue;
      if (this.getAchievementProgress(def) >= def.target) {
        this.state.achievements[def.id] = { unlocked: true, claimed: false };
        newlyUnlocked.push(def);
      }
    }
    return newlyUnlocked;
  }

  public hasUnclaimedAchievements(): boolean {
    return ACHIEVEMENT_DEFS.some((d) => {
      const st = this.state.achievements[d.id];
      return Boolean(st?.unlocked && !st.claimed);
    });
  }

  public claimAchievement(id: string): number {
    const def = ACHIEVEMENT_DEFS.find((d) => d.id === id);
    const st = this.state.achievements[id];
    if (!def || !st?.unlocked || st.claimed) return 0;
    st.claimed = true;
    this.state.coins += def.rewardCoins;
    this.state.totalEarned += def.rewardCoins;
    this.save();
    return def.rewardCoins;
  }

  // Derived gameplay stats
  public getNozzleRadiusMultiplier(): number {
    return 1 + (this.state.upgrades.nozzleWidth ?? 0) * 0.22;
  }

  public getPumpPowerMultiplier(): number {
    return 1 + (this.state.upgrades.pumpPressure ?? 0) * 0.28;
  }

  public getFoamPowerMultiplier(): number {
    return 1 + (this.state.upgrades.foamPotency ?? 0) * 0.35;
  }

  public getPayoutMultiplier(): number {
    return 1 + (this.state.upgrades.contractBonus ?? 0) * 0.2;
  }
}
