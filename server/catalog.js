// Catalog of everything the panel can install: server software, versions,
// plugins and mods. Kept in one place so the UI and API never disagree.

const SOFTWARE = [
  {
    id: 'paper', name: 'Paper', kind: 'plugins', category: 'Spigot forks',
    blurb: 'High performance Spigot fork. Best all-round choice for plugin servers.',
    accent: '#f7c948', supportsCracked: true, recommended: true,
    versions: ['1.21.8', '1.21.4', '1.21.1', '1.20.6', '1.20.4', '1.19.4', '1.18.2', '1.16.5', '1.12.2', '1.8.8']
  },
  {
    id: 'purpur', name: 'Purpur', kind: 'plugins', category: 'Spigot forks',
    blurb: 'Paper fork stuffed with gameplay toggles and extra optimisation.',
    accent: '#a78bfa', supportsCracked: true,
    versions: ['1.21.8', '1.21.4', '1.20.6', '1.20.4', '1.19.4', '1.18.2', '1.16.5']
  },
  {
    id: 'spigot', name: 'Spigot', kind: 'plugins', category: 'Spigot forks',
    blurb: 'The classic plugin platform. Maximum plugin compatibility.',
    accent: '#f59e0b', supportsCracked: true,
    versions: ['1.21.4', '1.20.4', '1.19.4', '1.16.5', '1.12.2', '1.8.8']
  },
  {
    id: 'folia', name: 'Folia', kind: 'plugins', category: 'Spigot forks',
    blurb: 'Regionised multithreading for very large player counts.',
    accent: '#34d399', supportsCracked: true,
    versions: ['1.21.4', '1.20.6']
  },
  {
    id: 'vanilla', name: 'Vanilla', kind: 'none', category: 'Official',
    blurb: 'Pure Mojang server. No plugins, no mods, exactly as shipped.',
    accent: '#8bc34a', supportsCracked: true,
    versions: ['1.21.8', '1.21.4', '1.20.6', '1.20.4', '1.19.4', '1.18.2', '1.16.5', '1.12.2', '1.8.9']
  },
  {
    id: 'fabric', name: 'Fabric', kind: 'mods', category: 'Modded',
    blurb: 'Lightweight modern mod loader. Great for performance mod packs.',
    accent: '#d4c5a0', supportsCracked: true, recommended: true,
    versions: ['1.21.8', '1.21.4', '1.21.1', '1.20.1', '1.19.2', '1.18.2', '1.16.5']
  },
  {
    id: 'forge', name: 'Forge', kind: 'mods', category: 'Modded',
    blurb: 'The original mod loader. Runs the big classic mod packs.',
    accent: '#5a6b8c', supportsCracked: true,
    versions: ['1.20.1', '1.19.2', '1.18.2', '1.16.5', '1.12.2', '1.7.10']
  },
  {
    id: 'neoforge', name: 'NeoForge', kind: 'mods', category: 'Modded',
    blurb: 'Community continuation of Forge for modern versions.',
    accent: '#f97316', supportsCracked: true,
    versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1']
  },
  {
    id: 'quilt', name: 'Quilt', kind: 'mods', category: 'Modded',
    blurb: 'Fabric-compatible loader with extra tooling.',
    accent: '#c084fc', supportsCracked: true,
    versions: ['1.21.1', '1.20.1', '1.19.2', '1.18.2']
  },
  {
    id: 'mohist', name: 'Mohist', kind: 'both', category: 'Hybrid',
    blurb: 'Forge + Bukkit hybrid: run mods and plugins side by side.',
    accent: '#22d3ee', supportsCracked: true,
    versions: ['1.20.1', '1.19.2', '1.18.2', '1.16.5', '1.12.2']
  },
  {
    id: 'arclight', name: 'Arclight', kind: 'both', category: 'Hybrid',
    blurb: 'Bukkit implementation on top of Fabric / NeoForge.',
    accent: '#38bdf8', supportsCracked: true,
    versions: ['1.21.1', '1.20.1', '1.19.2']
  },
  {
    id: 'velocity', name: 'Velocity', kind: 'plugins', category: 'Proxy',
    blurb: 'Modern proxy for linking a network of servers together.',
    accent: '#60a5fa', supportsCracked: true,
    versions: ['3.4.0', '3.3.0', '3.2.0']
  },
  {
    id: 'bungeecord', name: 'BungeeCord', kind: 'plugins', category: 'Proxy',
    blurb: 'The veteran proxy. Works with practically every network plugin.',
    accent: '#facc15', supportsCracked: true,
    versions: ['1.21', '1.20', '1.19']
  },
  {
    id: 'bedrock', name: 'Bedrock (PocketMine)', kind: 'plugins', category: 'Bedrock',
    blurb: 'Bedrock edition server for phones, consoles and Windows 10.',
    accent: '#4ade80', supportsCracked: false,
    versions: ['1.21.50', '1.21.20', '1.20.80']
  }
];

const PLUGINS = [
  { id: 'essentialsx', name: 'EssentialsX', cat: 'Essentials', desc: 'Homes, warps, kits, economy and 130+ core commands.', downloads: '48M', author: 'EssentialsX Team', for: 'plugins' },
  { id: 'luckperms', name: 'LuckPerms', cat: 'Permissions', desc: 'The permissions plugin. Ranks, groups, inheritance, web editor.', downloads: '42M', author: 'Luck', for: 'plugins' },
  { id: 'vault', name: 'Vault', cat: 'API', desc: 'Bridge between economy, permission and chat plugins.', downloads: '39M', author: 'Milkbowl', for: 'plugins' },
  { id: 'worldedit', name: 'WorldEdit', cat: 'Building', desc: 'In-game map editor. Copy, paste, brushes, schematics.', downloads: '35M', author: 'EngineHub', for: 'plugins' },
  { id: 'worldguard', name: 'WorldGuard', cat: 'Protection', desc: 'Region protection and world flags.', downloads: '31M', author: 'EngineHub', for: 'plugins' },
  { id: 'coreprotect', name: 'CoreProtect', cat: 'Protection', desc: 'Block logging and instant griefing rollback.', downloads: '22M', author: 'Intelli', for: 'plugins' },
  { id: 'viaversion', name: 'ViaVersion', cat: 'Compatibility', desc: 'Let newer clients join older servers.', downloads: '28M', author: 'ViaVersion', for: 'plugins' },
  { id: 'viabackwards', name: 'ViaBackwards', cat: 'Compatibility', desc: 'Let older clients join newer servers.', downloads: '19M', author: 'ViaVersion', for: 'plugins' },
  { id: 'authme', name: 'AuthMe Reloaded', cat: 'Cracked', desc: 'Password login for offline-mode (cracked) servers.', downloads: '14M', author: 'AuthMe Team', for: 'plugins', cracked: true },
  { id: 'fastlogin', name: 'FastLogin', cat: 'Cracked', desc: 'Auto-login premium accounts on a cracked server.', downloads: '6M', author: 'games647', for: 'plugins', cracked: true },
  { id: 'skinsrestorer', name: 'SkinsRestorer', cat: 'Cracked', desc: 'Real skins and capes for offline-mode players.', downloads: '11M', author: 'SkinsRestorer', for: 'plugins', cracked: true },
  { id: 'geyser', name: 'Geyser', cat: 'Compatibility', desc: 'Let Bedrock players join your Java server.', downloads: '17M', author: 'GeyserMC', for: 'plugins' },
  { id: 'floodgate', name: 'Floodgate', cat: 'Compatibility', desc: 'Bedrock players join without a Java account.', downloads: '12M', author: 'GeyserMC', for: 'plugins' },
  { id: 'placeholderapi', name: 'PlaceholderAPI', cat: 'API', desc: 'Placeholders shared across every plugin.', downloads: '25M', author: 'HelpChat', for: 'plugins' },
  { id: 'chunky', name: 'Chunky', cat: 'Performance', desc: 'Pre-generate your world to stop lag spikes.', downloads: '9M', author: 'pop4959', for: 'plugins' },
  { id: 'spark', name: 'spark', cat: 'Performance', desc: 'Profiler for finding what is eating your TPS.', downloads: '15M', author: 'Luck', for: 'plugins' },
  { id: 'discordsrv', name: 'DiscordSRV', cat: 'Social', desc: 'Two-way chat bridge between Minecraft and Discord.', downloads: '13M', author: 'Scarsz', for: 'plugins' },
  { id: 'dynmap', name: 'Dynmap', cat: 'Social', desc: 'Google-Maps style live web map of your world.', downloads: '16M', author: 'webbukkit', for: 'plugins' },
  { id: 'citizens', name: 'Citizens', cat: 'Gameplay', desc: 'Fully scriptable NPCs.', downloads: '10M', author: 'CitizensDev', for: 'plugins' },
  { id: 'mythicmobs', name: 'MythicMobs', cat: 'Gameplay', desc: 'Custom bosses, mobs, skills and loot tables.', downloads: '8M', author: 'MythicCraft', for: 'plugins' },
  { id: 'shopgui', name: 'ShopGUI+', cat: 'Economy', desc: 'GUI shop that pairs with your rank marketplace.', downloads: '7M', author: 'brc', for: 'plugins' },
  { id: 'multiverse', name: 'Multiverse-Core', cat: 'Worlds', desc: 'Host many worlds on one server with portals.', downloads: '20M', author: 'Multiverse', for: 'plugins' },
  { id: 'tab', name: 'TAB', cat: 'Cosmetic', desc: 'Custom tablist, nametags, scoreboard and bossbar.', downloads: '9M', author: 'NEZNAMY', for: 'plugins' },
  { id: 'graves', name: 'Graves', cat: 'Gameplay', desc: 'Death chests so nobody rage quits.', downloads: '4M', author: 'Ranull', for: 'plugins' }
];

const MODS = [
  { id: 'fabric-api', name: 'Fabric API', cat: 'Library', desc: 'Required hooks for nearly every Fabric mod.', downloads: '120M', author: 'FabricMC', for: 'mods' },
  { id: 'lithium', name: 'Lithium', cat: 'Performance', desc: 'General purpose server tick optimisation.', downloads: '40M', author: 'CaffeineMC', for: 'mods' },
  { id: 'ferritecore', name: 'FerriteCore', cat: 'Performance', desc: 'Cuts server memory usage dramatically.', downloads: '35M', author: 'malte0811', for: 'mods' },
  { id: 'starlight', name: 'Starlight', cat: 'Performance', desc: 'Rewritten light engine, way faster chunk loads.', downloads: '18M', author: 'Spottedleaf', for: 'mods' },
  { id: 'create', name: 'Create', cat: 'Tech', desc: 'Kinetic contraptions, trains and automation.', downloads: '60M', author: 'simibubi', for: 'mods' },
  { id: 'jei', name: 'Just Enough Items', cat: 'Utility', desc: 'Recipe viewer everybody expects in a pack.', downloads: '90M', author: 'mezz', for: 'mods' },
  { id: 'ae2', name: 'Applied Energistics 2', cat: 'Tech', desc: 'Digital storage networks and autocrafting.', downloads: '30M', author: 'AE2 Team', for: 'mods' },
  { id: 'terralith', name: 'Terralith', cat: 'Worldgen', desc: '100+ handcrafted biomes with vanilla blocks.', downloads: '25M', author: 'Stardust Labs', for: 'mods' },
  { id: 'ice-and-fire', name: 'Ice and Fire', cat: 'Adventure', desc: 'Dragons, dungeons and mythical creatures.', downloads: '20M', author: 'Alex', for: 'mods' },
  { id: 'alexsmobs', name: "Alex's Mobs", cat: 'Adventure', desc: '90+ new mobs with real behaviours.', downloads: '28M', author: 'Alex', for: 'mods' },
  { id: 'waystones', name: 'Waystones', cat: 'Utility', desc: 'Teleport network for large survival maps.', downloads: '45M', author: 'BlayTheNinth', for: 'mods' },
  { id: 'journeymap', name: 'JourneyMap', cat: 'Utility', desc: 'Server-friendly live minimap.', downloads: '50M', author: 'techbrew', for: 'mods' },
  { id: 'ftb-chunks', name: 'FTB Chunks', cat: 'Protection', desc: 'Claim chunks and protect builds on modded servers.', downloads: '22M', author: 'FTB', for: 'mods' },
  { id: 'spark-mod', name: 'spark (mod)', cat: 'Performance', desc: 'Profiler build for Fabric, Forge and NeoForge.', downloads: '14M', author: 'Luck', for: 'mods' }
];

const CATALOG = [...PLUGINS, ...MODS];

function softwareById(id) { return SOFTWARE.find(s => s.id === id); }

module.exports = { SOFTWARE, PLUGINS, MODS, CATALOG, softwareById };
