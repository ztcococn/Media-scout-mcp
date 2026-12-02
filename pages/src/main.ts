interface SourceStatusEntry {
  enabled: boolean;
  master_enabled?: boolean;
  auto_test_enabled?: boolean;
  configured: boolean;
  paid?: boolean;
  key_last4?: string;
  reason: string;
  masked: string;
  capabilities?: ("images" | "videos" | "audio")[];
}

interface PluginToggleEntry {
  key: string;
  id: string;
  category: "images" | "videos" | "audio";
  toggle_enabled: boolean;
  active: boolean;
  from_env: boolean;
  requires_key: boolean;
  configured: boolean;
  disabled_reason: string;
}

interface SecurityPolicyStatus {
  block_crawlers: boolean;
  rate_limit_enabled: boolean;
  rate_limit_rpm: number;
  bruteforce_enabled: boolean;
  bruteforce_max_failures: number;
  bruteforce_ban_sec: number;
}

interface BlacklistEntry {
  ip: string;
  reason: string;
  source: "manual" | "auto_bruteforce";
  expires_at: number;
  created_at: number;
}

interface SessionResponse {
  authenticated: boolean;
  needs_setup: boolean;
  auth_mode: "password";
  username: string | null;
  account_configured: boolean;
  account_username: string | null;
  account_from_env: boolean;
  client_ip: string;
}

interface McpAuthStatus {
  bearer_enabled: boolean;
  token: string;
  token_from_env: boolean;
  oauth_enabled: boolean;
  oauth_client_id: string;
  oauth_client_secret: string;
  oauth_from_env: boolean;
}

interface StatusResponse {
  service: string;
  version: string;
  storage: string;
  auth_required: boolean;
  enable_openverse: boolean;
  mcp_url: string | null;
  admin_account: {
    configured: boolean;
    username: string | null;
    from_env: boolean;
  };
  mcp_auth: McpAuthStatus;
  auto_test?: {
    interval_sec: number;
    disabled_sources: string[];
    last_run_at: number;
    last_summary: {
      mode?: string;
      ran_at?: number;
      duration_ms?: number;
      passed?: number;
      failed?: number;
      skipped?: number;
    } | null;
  };
  sources: Record<string, SourceStatusEntry>;
  plugin_toggles: {
    images: PluginToggleEntry[];
    videos: PluginToggleEntry[];
    audio: PluginToggleEntry[];
  };
  security: {
    client_ip: string;
    policy: SecurityPolicyStatus;
    blacklist: BlacklistEntry[];
  };
}

interface ProbeResponse {
  ok: boolean;
  latency_ms?: number;
  results?: number;
  warnings?: string[];
  error?: string;
}

interface ErrorResponse {
  error?: string;
}

type Lang = "zh" | "en";
type TabId = "sources" | "mcp" | "security" | "system";
type FilterKind = "all" | "images" | "icons" | "videos" | "audio" | "keyless" | "keyed" | "paid";

interface SourceKeyMeta {
  configKey: string;
  envName: string;
  label: string;
}

interface SourceInfoMeta {
  paid: boolean;
  zh: { title: string; desc: string; license: string };
  en: { title: string; desc: string; license: string };
}

interface UnifiedSourceItem {
  id: string;
  status: SourceStatusEntry;
  toggles: PluginToggleEntry[];
  categories: ("images" | "videos" | "audio")[];
  keyMeta: SourceKeyMeta | undefined;
  infoMeta: SourceInfoMeta | undefined;
}

const ENDPOINT_STORAGE_KEY = "ms_mcp_url";
const LANG_STORAGE_KEY = "ms_lang";
const VALID_TABS: readonly TabId[] = ["sources", "mcp", "security", "system"];

const I18N: Record<Lang, Record<string, string>> = {
  zh: {
    "brand.subtitle": "面向 AI 剪辑与创作的多源图片、视频与音频聚合检索服务",
    "action.refresh": "刷新",
    "action.logout": "退出登录",
    "action.copy": "复制",
    "action.copied": "已复制",
    "action.copyFailed": "复制失败",
    "action.generate": "随机生成",
    "action.saveToggles": "保存开关变更",
    "action.testAll": "一键全量测试",
    "action.testingAll": "正在并行测试…",
    "action.autoTestInterval": "自动测试",
    "autoTest.off": "关闭",
    "autoTest.1h": "每 1 小时",
    "autoTest.6h": "每 6 小时",
    "autoTest.12h": "每 12 小时",
    "autoTest.24h": "每 24 小时",
    "source.autoTestLabel": "启用",
    "source.autoTestTitle": "卡片总开关：关闭后整张卡片停用（内部子开关均不生效），且自动测速将跳过；测速失败时会自动关闭此开关",
    "source.masterOff": "总开关已关",
    "filter.icons": "图标",
    "action.saveKey": "保存 Key",
    "action.clear": "清空",
    "action.probe": "连通性测试",
    "action.probing": "探测中…",
    "action.unban": "解封",
    "tab.sources": "数据源与插件",
    "tab.mcp": "MCP 接入与鉴权",
    "tab.security": "安全防护",
    "tab.system": "账号与系统",
    "auth.loginTitle": "登录",
    "auth.setupTitle": "初始化管理员",
    "auth.loginHint": "请输入管理员账号与密码。",
    "auth.setupHint": "请设置管理员账号与密码。",
    "auth.loading": "正在加载…",
    "auth.username": "管理员账号",
    "auth.usernamePh": "输入管理员用户名",
    "auth.password": "管理员密码",
    "auth.passwordPh": "输入管理员密码",
    "auth.loginBtn": "登录",
    "auth.setupUsername": "设置管理员用户名",
    "auth.setupUsernamePh": "用户名",
    "auth.setupPassword": "管理员密码",
    "auth.setupPasswordPh": "至少 8 位",
    "auth.setupBtn": "创建并登录",
    "kpi.sources": "已启用数据源",
    "kpi.images": "活跃图片插件",
    "kpi.videos": "活跃视频插件",
    "kpi.audio": "活跃音频插件",
    "filter.all": "全部",
    "filter.images": "图片",
    "filter.videos": "视频",
    "filter.audio": "音频",
    "filter.keyless": "免 Key",
    "filter.keyed": "需 API Key",
    "filter.paid": "付费 API",
    "filter.searchPh": "筛选数据源名称…",
    "source.empty": "没有匹配的数据源，请调整筛选条件。",
    "source.emptyPaid": "没有匹配的付费 API 数据源。",
    "source.running": "运行中",
    "source.missingKey": "缺 API Key",
    "source.stopped": "已停用",
    "source.anonKey": "匿名/待配 Key",
    "source.keylessNote": "免 API Key 公共数据源",
    "source.keyPh": "输入 API Key",
    "source.enterKey": "请先输入 API Key",
    "source.catSearch": "检索",
    "source.pending": "待保存",
    "source.off": "关闭",
    "source.active": "生效",
    "mcp.title": "MCP 鉴权与端点设置",
    "mcp.hint": "配置客户端连接地址与鉴权凭据。",
    "mcp.endpoint": "MCP 服务地址",
    "mcp.tokenPh": "留空则不启用",
    "mcp.oauthId": "OAuth 2.0 客户端 ID",
    "mcp.saveBtn": "保存 MCP 鉴权设置",
    "mcp.clearOauth": "关闭并清空 OAuth",
    "mcp.clientConfig": "Agent 客户端配置",
    "mcp.copyJson": "一键复制 JSON",
    "mcp.clientHint": "复制以下配置到 MCP 客户端，修改左侧内容将实时同步。",
    "mcp.oauthEndpoints": "OAuth 2.0 端点",
    "mcp.discovery": "自动发现",
    "mcp.authorize": "授权",
    "mcp.tokenEndpoint": "令牌",
    "sec.policyTitle": "防护策略",
    "sec.policyHint": "配置基础访问防护与黑名单规则。",
    "sec.crawlers": "反爬虫与敏感路径拦截",
    "sec.crawlersDesc": "拦截常见漏洞扫描器 UA 及敏感探测路径",
    "sec.rateLimit": "单 IP 频率限制",
    "sec.rateLimitDesc": "限制单个 IP 每分钟的请求次数",
    "sec.rpm": "每分钟上限 (RPM)",
    "sec.bruteforce": "防爆破自动拉黑",
    "sec.bruteforceDesc": "认证连续失败达到阈值后临时封禁该 IP",
    "sec.maxFailures": "10 分钟内失败阈值",
    "sec.banSec": "封禁时长 (秒)",
    "sec.savePolicy": "保存防护策略",
    "sec.blacklistTitle": "IP 黑名单管理",
    "sec.ipLabel": "IP 或 IPv4 CIDR",
    "sec.reasonLabel": "封禁原因",
    "sec.reasonPh": "恶意扫描 / 滥用请求",
    "sec.ttlLabel": "时长",
    "sec.ttlForever": "永久封禁",
    "sec.ttl30m": "30 分钟",
    "sec.ttl24h": "24 小时",
    "sec.ttl7d": "7 天",
    "sec.addBtn": "加入黑名单",
    "sec.colIp": "IP / 网段",
    "sec.colSource": "来源",
    "sec.colReason": "原因",
    "sec.colExpiry": "有效期",
    "sec.colAction": "操作",
    "sec.emptyBlacklist": "当前黑名单为空",
    "sec.srcAuto": "自动防爆破",
    "sec.srcManual": "手动封禁",
    "sys.accountTitle": "后台管理员账号",
    "sys.accountHint": "修改当前后台管理员的用户名与密码。",
    "sys.curPass": "当前密码",
    "sys.curPassPh": "输入当前密码",
    "sys.username": "管理员用户名",
    "sys.newPass": "新密码",
    "sys.saveAccount": "保存管理员账号密码",
    "sys.envTitle": "运行状态与会话",
    "sys.service": "服务名称",
    "sys.version": "版本号",
    "sys.authMode": "鉴权模式",
    "sys.clientIp": "当前来访 IP",
    "sys.logoutBtn": "退出当前会话",
    "msg.saving": "正在保存…",
    "msg.saved": "已保存，立即生效",
    "msg.loggedOut": "未登录",
    "msg.offline": "离线",
    "msg.managedByEnv": "由环境变量托管",
    "msg.accessDenied": "拒绝访问",
    "msg.loadFailed": "状态加载失败",
    "msg.connFailed": "连接失败",
    "msg.reqFailed": "请求失败",
    "nav.label": "控制台分区",
    "action.switchLang": "切换语言 (中文 / English)",
    "source.paidTag": "付费 API",
    "source.notConfigured": "未配置",
    "source.envOn": "环境变量 · 开",
    "source.envOff": "环境变量 · 关",
    "source.anon": "匿名",
    "mcp.tokenLabel": "MCP Bearer 令牌",
    "mcp.oauthSecret": "OAuth 2.0 客户端密钥",
    "sys.envManaged": "环境变量",
    "sys.authModePassword": "账号密码会话",
    "page.title": "media-scout-mcp — 素材检索控制台"
  },
  en: {
    "brand.subtitle": "Multi-source image, video & audio search service for AI editing and content creation",
    "action.refresh": "Refresh",
    "action.logout": "Sign Out",
    "action.copy": "Copy",
    "action.copied": "Copied",
    "action.copyFailed": "Failed",
    "action.generate": "Generate",
    "action.saveToggles": "Save Toggle Changes",
    "action.testAll": "Test All & Sync",
    "action.testingAll": "Testing in parallel…",
    "action.autoTestInterval": "Auto-test",
    "autoTest.off": "Off",
    "autoTest.1h": "Every 1h",
    "autoTest.6h": "Every 6h",
    "autoTest.12h": "Every 12h",
    "autoTest.24h": "Every 24h",
    "source.autoTestLabel": "Enable",
    "source.autoTestTitle": "Card master switch: disables all capabilities on this card and skips auto-testing; auto-test turns this off on failure",
    "source.masterOff": "Master Off",
    "filter.icons": "Icons",
    "action.saveKey": "Save Key",
    "action.clear": "Clear",
    "action.probe": "Test",
    "action.probing": "Testing…",
    "action.unban": "Unban",
    "tab.sources": "Sources & Plugins",
    "tab.mcp": "MCP & Auth",
    "tab.security": "Security",
    "tab.system": "Account & System",
    "auth.loginTitle": "Sign In",
    "auth.setupTitle": "Initialize Admin",
    "auth.loginHint": "Enter your administrator username and password.",
    "auth.setupHint": "Create an administrator account to continue.",
    "auth.loading": "Loading…",
    "auth.username": "Username",
    "auth.usernamePh": "Admin username",
    "auth.password": "Password",
    "auth.passwordPh": "Admin password",
    "auth.loginBtn": "Sign In",
    "auth.setupUsername": "Admin Username",
    "auth.setupUsernamePh": "Username",
    "auth.setupPassword": "Password",
    "auth.setupPasswordPh": "At least 8 characters",
    "auth.setupBtn": "Create & Sign In",
    "kpi.sources": "Active Sources",
    "kpi.images": "Image Plugins",
    "kpi.videos": "Video Plugins",
    "kpi.audio": "Audio Plugins",
    "filter.all": "All",
    "filter.images": "Images",
    "filter.videos": "Videos",
    "filter.audio": "Audio",
    "filter.keyless": "Keyless",
    "filter.keyed": "API Key",
    "filter.paid": "Paid API",
    "filter.searchPh": "Filter sources…",
    "source.empty": "No matching sources. Adjust your filters.",
    "source.emptyPaid": "No matching paid API sources.",
    "source.running": "Active",
    "source.missingKey": "Key Required",
    "source.stopped": "Disabled",
    "source.anonKey": "Anon / Optional Key",
    "source.keylessNote": "Keyless public source",
    "source.keyPh": "Enter API Key",
    "source.enterKey": "Please enter an API Key",
    "source.catSearch": "Search",
    "source.pending": "Unsaved",
    "source.off": "Off",
    "source.active": "Active",
    "mcp.title": "MCP Endpoint & Credentials",
    "mcp.hint": "Configure your MCP endpoint and authentication credentials.",
    "mcp.endpoint": "MCP Endpoint URL",
    "mcp.tokenPh": "Leave blank to disable",
    "mcp.oauthId": "OAuth 2.0 Client ID",
    "mcp.saveBtn": "Save Auth Settings",
    "mcp.clearOauth": "Clear OAuth",
    "mcp.clientConfig": "Agent Client JSON",
    "mcp.copyJson": "Copy JSON",
    "mcp.clientHint": "Copy into your MCP client; updates live as you edit.",
    "mcp.oauthEndpoints": "OAuth 2.0 Endpoints",
    "mcp.discovery": "Discovery",
    "mcp.authorize": "Authorize",
    "mcp.tokenEndpoint": "Token",
    "sec.policyTitle": "Protection Policy",
    "sec.policyHint": "Configure basic access protection and rate limits.",
    "sec.crawlers": "Block Scanners & Trap Paths",
    "sec.crawlersDesc": "Block known vulnerability scanners and sensitive probe paths",
    "sec.rateLimit": "Per-IP Rate Limiting",
    "sec.rateLimitDesc": "Limit maximum requests per minute for a single IP",
    "sec.rpm": "Requests / Minute (RPM)",
    "sec.bruteforce": "Auto-Ban Brute Force",
    "sec.bruteforceDesc": "Temporarily ban IPs after repeated auth failures",
    "sec.maxFailures": "Max Failures (10 min)",
    "sec.banSec": "Ban Duration (sec)",
    "sec.savePolicy": "Save Policy",
    "sec.blacklistTitle": "IP Blacklist",
    "sec.ipLabel": "IP or IPv4 CIDR",
    "sec.reasonLabel": "Reason",
    "sec.reasonPh": "Scanner / abuse",
    "sec.ttlLabel": "Duration",
    "sec.ttlForever": "Permanent",
    "sec.ttl30m": "30 Minutes",
    "sec.ttl24h": "24 Hours",
    "sec.ttl7d": "7 Days",
    "sec.addBtn": "Add to Blacklist",
    "sec.colIp": "IP / CIDR",
    "sec.colSource": "Source",
    "sec.colReason": "Reason",
    "sec.colExpiry": "Expires",
    "sec.colAction": "Action",
    "sec.emptyBlacklist": "Blacklist is empty",
    "sec.srcAuto": "Auto Ban",
    "sec.srcManual": "Manual",
    "sys.accountTitle": "Admin Account",
    "sys.accountHint": "Update the console administrator username and password.",
    "sys.curPass": "Current Password",
    "sys.curPassPh": "Enter current password",
    "sys.username": "Username",
    "sys.newPass": "New Password",
    "sys.saveAccount": "Save Account",
    "sys.envTitle": "Service & Session",
    "sys.service": "Service",
    "sys.version": "Version",
    "sys.authMode": "Auth Mode",
    "sys.clientIp": "Client IP",
    "sys.logoutBtn": "Sign Out",
    "msg.saving": "Saving…",
    "msg.saved": "Saved and applied",
    "msg.loggedOut": "Signed out",
    "msg.offline": "Offline",
    "msg.managedByEnv": "Managed by env",
    "msg.accessDenied": "Access denied",
    "msg.loadFailed": "Failed to load status",
    "msg.connFailed": "Connection failed",
    "msg.reqFailed": "Request failed",
    "nav.label": "Console sections",
    "action.switchLang": "Switch language (中文 / English)",
    "source.paidTag": "Paid API",
    "source.notConfigured": "Not configured",
    "source.envOn": "Env · On",
    "source.envOff": "Env · Off",
    "source.anon": "Anon",
    "mcp.tokenLabel": "MCP Bearer Token",
    "mcp.oauthSecret": "OAuth 2.0 Client Secret",
    "sys.envManaged": "Env",
    "sys.authModePassword": "Password Session",
    "page.title": "media-scout-mcp — Media Search Console"
  }
};

const SOURCE_KEY_MAP: Record<string, SourceKeyMeta> = {
  pexels: { configKey: "pexels_api_key", envName: "PEXELS_API_KEY", label: "Pexels API Key" },
  pixabay: { configKey: "pixabay_api_key", envName: "PIXABAY_API_KEY", label: "Pixabay API Key" },
  unsplash: { configKey: "unsplash_access_key", envName: "UNSPLASH_ACCESS_KEY", label: "Unsplash Access Key" },
  openverse: { configKey: "openverse_api_key", envName: "OPENVERSE_API_KEY", label: "Openverse API Key" },
  coverr: { configKey: "coverr_api_key", envName: "COVERR_API_KEY", label: "Coverr API Key" },
  freesound: { configKey: "freesound_api_key", envName: "FREESOUND_API_KEY", label: "Freesound API Key" },
  jamendo: { configKey: "jamendo_client_id", envName: "JAMENDO_CLIENT_ID", label: "Jamendo Client ID" },
  freepik: { configKey: "freepik_api_key", envName: "FREEPIK_API_KEY", label: "Freepik API Key" },
  shutterstock: { configKey: "shutterstock_api_token", envName: "SHUTTERSTOCK_API_TOKEN", label: "Shutterstock API Token" },
  klipy: { configKey: "klipy_api_key", envName: "KLIPY_API_KEY", label: "KLIPY API Key" },
  epidemicsound: { configKey: "epidemic_sound_api_key", envName: "EPIDEMIC_SOUND_API_KEY", label: "Epidemic Sound API Key" }
};

const SOURCE_INFO_MAP: Record<string, SourceInfoMeta> = {
  pexels: {
    paid: false,
    zh: { title: "Pexels", desc: "高质量实拍摄影图与高清/4K 视频 B-roll 库，适合短视频与宣传片。", license: "Pexels License · 可商用免署名 · 免费 API Key" },
    en: { title: "Pexels", desc: "High-resolution stock photography and HD/4K video B-roll for creators.", license: "Pexels License · Commercial free · Free API Key" }
  },
  pixabay: {
    paid: false,
    zh: { title: "Pixabay", desc: "综合摄影、插画、矢量图与视频素材库，中文与英文检索均友好。", license: "Pixabay License · 可商用免署名 · 免费 API Key" },
    en: { title: "Pixabay", desc: "Photos, illustrations, vectors, and stock video clips.", license: "Pixabay License · Commercial free · Free API Key" }
  },
  unsplash: {
    paid: false,
    zh: { title: "Unsplash", desc: "电影感与生活方式高清摄影图库，适合封面图与视觉背景。", license: "Unsplash License · 可商用免署名 · 免费 API Key" },
    en: { title: "Unsplash", desc: "Curated editorial and lifestyle photography library.", license: "Unsplash License · Commercial free · Free API Key" }
  },
  openverse: {
    paid: false,
    zh: { title: "Openverse", desc: "聚合全球 Creative Commons 开放授权图片与音频素材。", license: "CC 协议（按单条素材署名要求）· 音频免 Key，图片建议配 Key" },
    en: { title: "Openverse", desc: "Openly licensed Creative Commons images and audio tracks.", license: "CC licenses (check attribution) · Keyless audio, key recommended for images" }
  },
  coverr: {
    paid: false,
    zh: { title: "Coverr", desc: "精选高质量电影感视频空镜与背景音乐（BGM）。", license: "Coverr License · 免费档可商用但需署名 · 需 API Key" },
    en: { title: "Coverr", desc: "Curated cinematic stock videos and background music.", license: "Coverr License · Commercial allowed (free tier requires attribution)" }
  },
  wikimedia: {
    paid: false,
    zh: { title: "Wikimedia Commons", desc: "维基媒体共享资源库，涵盖历史资料、科普图、视频与 OGG/MP3 音频。", license: "CC / Public Domain · 免 Key 即用" },
    en: { title: "Wikimedia Commons", desc: "Open repository of educational media, historical photos, video, and audio.", license: "CC / Public Domain · Keyless" }
  },
  cn_web: {
    paid: false,
    zh: { title: "中文网页图片聚合", desc: "聚合 Bing 中国、百度、搜狗、360 图片搜索，适合中文热点与本地实体配图。", license: "网页公开抓取（非商用）· 商用前请核实原站版权" },
    en: { title: "CN Web Image Search", desc: "Aggregates Bing CN, Baidu, Sogou, and 360 image search for Chinese keywords.", license: "Non-commercial web search · Verify origin copyright before publishing" }
  },
  nasa: {
    paid: false,
    zh: { title: "NASA 媒体库", desc: "美国宇航局官方太空、地球、火箭与天文高清图片及视频。", license: "Public Domain (NASA) · 公版免费 · 免 Key" },
    en: { title: "NASA Image & Video Library", desc: "Official NASA space, astronomy, and Earth imagery and footage.", license: "Public Domain · Keyless" }
  },
  archive: {
    paid: false,
    zh: { title: "Internet Archive", desc: "互联网档案馆 Prelinger 复古影像、纪录片与历史资料视频库。", license: "Public Domain · 可商用 · 免 Key" },
    en: { title: "Internet Archive", desc: "Vintage Prelinger films, archival footage, and historical video clips.", license: "Public Domain · Keyless" }
  },
  mixkit: {
    paid: false,
    zh: { title: "Mixkit", desc: "Envato 旗下免费高清视频片段、转场音效（SFX）与 BGM 音乐。", license: "Mixkit License · 可商用免署名 · 免 Key" },
    en: { title: "Mixkit", desc: "Free stock video clips, sound effects (SFX), and music tracks by Envato.", license: "Mixkit License · Commercial free · Keyless" }
  },
  iconify: {
    paid: false,
    zh: { title: "Iconify", desc: "聚合 150+ 开源图标集（Lucide/MDI 等）的 SVG 直链，支持 URL 改色改尺寸。", license: "开源图标协议（MIT/Apache 等）· 免 Key · 图标专用" },
    en: { title: "Iconify", desc: "150+ open-source icon sets served as customizable SVG URLs.", license: "Open-source icon licenses · Keyless · Icons only" }
  },
  cleveland: {
    paid: false,
    zh: { title: "克利夫兰艺术博物馆", desc: "海量世界名画、雕塑与艺术品超清馆藏开放图库。", license: "CC0 公版免费可商用 · 免 Key" },
    en: { title: "Cleveland Museum of Art", desc: "High-resolution fine art paintings, sculptures, and museum collections.", license: "CC0 Public Domain · Keyless" }
  },
  freesound: {
    paid: false,
    zh: { title: "Freesound", desc: "全球大型开源社区音效（SFX）与环境音素材库，涵盖转场、拟音与自然声景。", license: "Creative Commons（CC0 / CC-BY）· 免费 API Key" },
    en: { title: "Freesound", desc: "Collaborative open database of sound effects (SFX), foley, and ambient field recordings.", license: "Creative Commons (CC0 / CC-BY) · Free API Key" }
  },
  jamendo: {
    paid: false,
    zh: { title: "Jamendo", desc: "独立音乐人曲库，提供丰富风格的背景音乐（BGM）与人声曲目。", license: "Creative Commons（个人免费，商用需商业授权）· 免费 Client ID" },
    en: { title: "Jamendo", desc: "Independent music catalog offering diverse background music (BGM) tracks.", license: "Creative Commons (non-commercial free; commercial license available) · Free Client ID" }
  },
  freepik: {
    paid: true,
    zh: { title: "Freepik", desc: "商业级摄影图、矢量插画与设计素材库，适合营销视觉与平面创作。", license: "Freepik API 商业授权 · 付费 API Key" },
    en: { title: "Freepik", desc: "Commercial-grade stock photography, vectors, and design assets.", license: "Freepik API commercial license · Paid API Key" }
  },
  shutterstock: {
    paid: true,
    zh: { title: "Shutterstock", desc: "全球大型商业正版图库、高清视频 B-roll 与配乐/音效综合媒体库。", license: "Shutterstock 商业授权 · 付费 API Token" },
    en: { title: "Shutterstock", desc: "Major commercial stock library covering photos, HD video B-roll, and audio tracks.", license: "Shutterstock commercial license · Paid API Token" }
  },
  klipy: {
    paid: false,
    zh: { title: "KLIPY", desc: "免费 GIF 动图、贴纸与反应表情检索库（Tenor 替代方案），适合短视频弹幕与转场。", license: "KLIPY API · 免费 API Key" },
    en: { title: "KLIPY", desc: "Free GIF, sticker, and reaction meme search library for creators.", license: "KLIPY API · Free API Key" }
  },
  vam: {
    paid: false,
    zh: { title: "英国 V&A 博物馆", desc: "伦敦维多利亚与艾尔伯特博物馆开放图库，主打平面海报、设计、时尚与摄影馆藏。", license: "V&A Open Access · 免 Key（非商用与编辑参考）" },
    en: { title: "Victoria & Albert Museum", desc: "London V&A Museum open collection of posters, design, fashion, and photography.", license: "V&A Open Access · Keyless (editorial / non-commercial)" }
  },
  inaturalist: {
    paid: false,
    zh: { title: "iNaturalist 生态摄影", desc: "全球社区生物多样性摄影库，支持过滤 CC0/CC-BY 野生动植物与自然微距高清图。", license: "CC0 / CC-BY 可商用 · 免 Key" },
    en: { title: "iNaturalist", desc: "Global wildlife, plant, and nature photography filtered to CC0/CC-BY licenses.", license: "CC0 / CC-BY Commercial · Keyless" }
  },
  met: {
    paid: false,
    zh: { title: "大都会艺术博物馆", desc: "纽约大都会艺术博物馆 49 万+ 件公开馆藏名画、文物与雕塑高清图库。", license: "CC0 公版免费可商用 · 免 Key" },
    en: { title: "The Metropolitan Museum of Art", desc: "Over 490,000 public-domain artworks, paintings, and artifacts from The Met.", license: "CC0 Public Domain · Keyless" }
  },
  artic: {
    paid: false,
    zh: { title: "芝加哥艺术博物馆", desc: "13 万+ 件馆藏艺术品高清 IIIF 图像接口，内置公版过滤。", license: "CC0 公版免费可商用 · 免 Key" },
    en: { title: "Art Institute of Chicago", desc: "High-resolution IIIF artworks and public-domain masterpieces.", license: "CC0 Public Domain · Keyless" }
  },
  epidemicsound: {
    paid: true,
    zh: { title: "Epidemic Sound", desc: "面向创作者的专业级版权配乐（BGM）与音效（SFX）曲库。", license: "Epidemic Sound 商业授权 · 付费 API（含免费测试层）" },
    en: { title: "Epidemic Sound", desc: "Creator-grade commercial background music (BGM) and sound effects (SFX).", license: "Epidemic Sound commercial license · Paid API (free dev tier available)" }
  }
};

function detectInitialLang(): Lang {
  const saved = localStorage.getItem(LANG_STORAGE_KEY);
  if (saved === "zh" || saved === "en") {
    return saved;
  }
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

let currentLang: Lang = detectInitialLang();
let latestStatus: StatusResponse | null = null;
let latestSession: SessionResponse | null = null;
let activeFilter: FilterKind = "all";
let searchQuery = "";
const pendingToggleChanges = new Map<string, boolean>();
interface ProbeCacheEntry {
  ok: boolean;
  results?: number | undefined;
  latencyMs?: number | undefined;
  error?: string | undefined;
}
const probeCache = new Map<string, ProbeCacheEntry>();

function formatProbeEntry(entry: ProbeCacheEntry): string {
  if (entry.ok) {
    return currentLang === "zh"
      ? `正常 · ${entry.results ?? 0} 条 · ${entry.latencyMs ?? 0}ms`
      : `OK · ${entry.results ?? 0} results · ${entry.latencyMs ?? 0}ms`;
  }
  return entry.error ?? t("msg.reqFailed");
}

function formatKeyState(item: UnifiedSourceItem): string {
  const last4 =
    item.status.key_last4 ??
    item.status.masked.match(/\*{4}([^)\s]+)/)?.[1];
  if (last4) {
    return currentLang === "zh" ? `已配置 (****${last4})` : `Configured (****${last4})`;
  }
  if (item.keyMeta) {
    return t("source.notConfigured");
  }
  return t("source.keylessNote");
}

function t(key: string): string {
  return I18N[currentLang][key] ?? I18N.zh[key] ?? key;
}

function categoryLabel(cat: "images" | "videos" | "audio"): string {
  return t(`filter.${cat}`);
}

function applyTranslations(): void {
  document.documentElement.lang = currentLang === "zh" ? "zh-CN" : "en";
  document.title = t("page.title");
  getRequiredElement<HTMLButtonElement>("lang-toggle-btn").textContent = currentLang === "zh" ? "EN" : "中文";

  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const key = el.dataset["i18n"];
    if (key) {
      el.textContent = t(key);
    }
  }
  for (const el of document.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]")) {
    const key = el.dataset["i18nPlaceholder"];
    if (key) {
      el.placeholder = t(key);
    }
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-title]")) {
    const key = el.dataset["i18nTitle"];
    if (key) {
      el.title = t(key);
    }
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-aria]")) {
    const key = el.dataset["i18nAria"];
    if (key) {
      el.setAttribute("aria-label", t(key));
    }
  }

  if (latestSession) {
    updateAuthShell(latestSession);
    if (!latestSession.authenticated) {
      getRequiredElement<HTMLElement>("service-meta").textContent = t("msg.loggedOut");
    }
  }
  if (latestStatus) {
    updateKpis(latestStatus);
    renderSourcesGrid();
    populateSecurityPanel(latestStatus);
    populateAccountAndSystemPanel(latestStatus, latestSession);
  }
  updateSaveTogglesButton();
}

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

function generateSecret(byteLength: number, prefix = ""): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  const encoded = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `${prefix}${encoded}`;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return { ...(extra ?? {}) };
}

function setBanner(element: HTMLElement, text: string, kind: "ok" | "err" | "warn" | "neutral"): void {
  element.textContent = text;
  element.className = "banner";
  if (kind === "ok") {
    element.classList.add("banner-ok");
  } else if (kind === "err") {
    element.classList.add("banner-err");
  } else if (kind === "warn") {
    element.classList.add("banner-warn");
  }
}

function setGlobalBanner(text: string, kind: "warn" | "err" | "none"): void {
  const el = getRequiredElement<HTMLElement>("global-banner");
  if (kind === "none" || !text) {
    el.hidden = true;
    el.textContent = "";
    el.className = "global-banner";
    return;
  }
  el.hidden = false;
  el.textContent = text;
  el.className = `global-banner ${kind === "err" ? "banner-err" : "banner-warn"}`;
}

async function copyText(value: string, button: HTMLButtonElement): Promise<void> {
  const original = button.textContent ?? t("action.copy");
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = t("action.copied");
  } catch {
    button.textContent = t("action.copyFailed");
  }
  window.setTimeout(() => {
    button.textContent = original;
  }, 1500);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<{ status: number; ok: boolean; data: T }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const resp = await fetch(url, {
      ...init,
      credentials: "same-origin",
      signal: controller.signal
    });
    const data = (await resp.json()) as T;
    return { status: resp.status, ok: resp.ok, data };
  } finally {
    window.clearTimeout(timer);
  }
}

function switchTab(next: TabId, syncHash = true): void {
  for (const id of VALID_TABS) {
    const btn = getRequiredElement<HTMLButtonElement>(`tab-btn-${id}`);
    const panel = getRequiredElement<HTMLElement>(`tab-panel-${id}`);
    const isActive = id === next;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
    panel.hidden = !isActive;
  }
  if (syncHash && window.location.hash !== `#${next}`) {
    window.history.replaceState(null, "", `#${next}`);
  }
}

function readInitialTabFromHash(): TabId {
  const raw = window.location.hash.replace(/^#/, "").trim();
  if ((VALID_TABS as readonly string[]).includes(raw)) {
    return raw as TabId;
  }
  return "sources";
}

function updateSaveTogglesButton(): void {
  const btn = getRequiredElement<HTMLButtonElement>("save-toggles-btn");
  const count = pendingToggleChanges.size;
  btn.disabled = count === 0;
  btn.textContent = count > 0 ? `${t("action.saveToggles")} (${count})` : t("action.saveToggles");
}

function buildUnifiedSources(data: StatusResponse): UnifiedSourceItem[] {
  const togglesBySource = new Map<string, PluginToggleEntry[]>();
  const allToggles = [
    ...data.plugin_toggles.images,
    ...data.plugin_toggles.videos,
    ...data.plugin_toggles.audio
  ];
  for (const entry of allToggles) {
    const list = togglesBySource.get(entry.id) ?? [];
    list.push(entry);
    togglesBySource.set(entry.id, list);
  }

  const items: UnifiedSourceItem[] = [];
  for (const [id, status] of Object.entries(data.sources)) {
    const toggles = togglesBySource.get(id) ?? [];
    const categories = Array.from(
      new Set<"images" | "videos" | "audio">([
        ...(status.capabilities ?? []),
        ...toggles.map((t) => t.category)
      ])
    );
    items.push({
      id,
      status,
      toggles,
      categories,
      keyMeta: SOURCE_KEY_MAP[id],
      infoMeta: SOURCE_INFO_MAP[id]
    });
  }

  items.sort((a, b) => {
    const aKeyed = a.keyMeta ? 0 : 1;
    const bKeyed = b.keyMeta ? 0 : 1;
    if (aKeyed !== bKeyed) {
      return aKeyed - bKeyed;
    }
    return a.id.localeCompare(b.id);
  });

  return items;
}

function updateKpis(data: StatusResponse): void {
  const sourceList = Object.values(data.sources);
  const enabledSources = sourceList.filter((s) => s.enabled).length;
  const activeImages = data.plugin_toggles.images.filter((p) => p.active).length;
  const activeVideos = data.plugin_toggles.videos.filter((p) => p.active).length;
  const activeAudio = data.plugin_toggles.audio.filter((p) => p.active).length;

  getRequiredElement<HTMLElement>("kpi-sources-active").textContent = String(enabledSources);
  getRequiredElement<HTMLElement>("kpi-sources-total").textContent =
    currentLang === "zh" ? `共 ${sourceList.length} 个数据源` : `${sourceList.length} total sources`;
  getRequiredElement<HTMLElement>("kpi-images-active").textContent = `${activeImages} / ${data.plugin_toggles.images.length}`;
  getRequiredElement<HTMLElement>("kpi-videos-active").textContent = `${activeVideos} / ${data.plugin_toggles.videos.length}`;
  getRequiredElement<HTMLElement>("kpi-audio-active").textContent = `${activeAudio} / ${data.plugin_toggles.audio.length}`;

  getRequiredElement<HTMLElement>("tab-badge-sources").textContent = `${enabledSources}/${sourceList.length}`;
  const blBadge = getRequiredElement<HTMLElement>("tab-badge-blacklist");
  const blCount = data.security.blacklist.length;
  blBadge.textContent = String(blCount);
  blBadge.hidden = blCount === 0;
}

function matchesSourceFilter(item: UnifiedSourceItem): boolean {
  if (activeFilter === "images" && !item.categories.includes("images")) {
    return false;
  }
  if (activeFilter === "icons" && item.id !== "iconify") {
    return false;
  }
  if (activeFilter === "videos" && !item.categories.includes("videos")) {
    return false;
  }
  if (activeFilter === "audio" && !item.categories.includes("audio")) {
    return false;
  }
  if (activeFilter === "keyed" && !item.keyMeta) {
    return false;
  }
  if (activeFilter === "keyless" && item.keyMeta) {
    return false;
  }
  if (activeFilter === "paid" && !(item.status.paid || item.infoMeta?.paid)) {
    return false;
  }
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    const localizedInfo = item.infoMeta ? item.infoMeta[currentLang] : undefined;
    const haystack = `${item.id} ${localizedInfo?.title ?? ""} ${localizedInfo?.desc ?? ""} ${item.categories.map(categoryLabel).join(" ")}`.toLowerCase();
    if (!haystack.includes(q)) {
      return false;
    }
  }
  return true;
}

function renderSourcesGrid(): void {
  const grid = getRequiredElement<HTMLElement>("sources-grid");
  grid.replaceChildren();

  if (!latestStatus) {
    return;
  }

  const allItems = buildUnifiedSources(latestStatus);
  const filtered = allItems.filter(matchesSourceFilter);

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = activeFilter === "paid" ? t("source.emptyPaid") : t("source.empty");
    grid.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const card = document.createElement("article");
    card.className = "source-card";

    const cardDirty = item.toggles.some((tEntry) => pendingToggleChanges.has(tEntry.key));
    if (cardDirty) {
      card.classList.add("is-dirty");
    }

    const head = document.createElement("div");
    head.className = "source-card-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "source-title-wrap";

    const titleRow = document.createElement("div");
    titleRow.className = "source-title-row";

    const nameEl = document.createElement("span");
    nameEl.className = "source-name";
    nameEl.textContent = item.id;

    const masterEnabled = item.status.master_enabled !== false && item.status.auto_test_enabled !== false;
    const statusBadge = document.createElement("span");
    if (!masterEnabled) {
      statusBadge.className = "badge badge-off";
      statusBadge.textContent = t("source.stopped");
    } else if (item.status.enabled) {
      statusBadge.className = "badge badge-ok";
      statusBadge.textContent = t("source.running");
    } else if (item.keyMeta && !item.status.configured) {
      statusBadge.className = "badge badge-warn";
      statusBadge.textContent = item.id === "openverse" ? t("source.anonKey") : t("source.missingKey");
    } else {
      statusBadge.className = "badge badge-off";
      statusBadge.textContent = t("source.stopped");
    }

    titleRow.appendChild(nameEl);
    titleRow.appendChild(statusBadge);
    if (item.status.paid || item.infoMeta?.paid) {
      const paidBadge = document.createElement("span");
      paidBadge.className = "badge badge-paid";
      paidBadge.textContent = t("source.paidTag");
      titleRow.appendChild(paidBadge);
    }

    const capTags = document.createElement("div");
    capTags.className = "cap-tags";
    for (const cat of item.categories) {
      const tag = document.createElement("span");
      tag.className = "cap-tag";
      tag.textContent = categoryLabel(cat);
      capTags.appendChild(tag);
    }
    if (item.id === "iconify") {
      const iconTag = document.createElement("span");
      iconTag.className = "cap-tag";
      iconTag.textContent = t("filter.icons");
      capTags.appendChild(iconTag);
    }

    titleWrap.appendChild(titleRow);
    titleWrap.appendChild(capTags);
    head.appendChild(titleWrap);

    if (!masterEnabled) {
      card.classList.add("is-master-disabled");
    }

    const headActions = document.createElement("div");
    headActions.className = "source-head-actions";

    const autoPill = document.createElement("label");
    autoPill.className = "autotest-pill";
    autoPill.htmlFor = `autotest-${item.id}`;
    autoPill.title = t("source.autoTestTitle");

    const autoText = document.createElement("span");
    autoText.textContent = t("source.autoTestLabel");

    const autoSwitch = document.createElement("input");
    autoSwitch.id = `autotest-${item.id}`;
    autoSwitch.type = "checkbox";
    autoSwitch.className = "switch-input";
    autoSwitch.checked = masterEnabled;
    autoSwitch.addEventListener("change", () => {
      void toggleCardMasterSwitch(item.id, autoSwitch.checked, autoSwitch);
    });

    autoPill.appendChild(autoText);
    autoPill.appendChild(autoSwitch);
    headActions.appendChild(autoPill);

    if (item.infoMeta) {
      const info = item.infoMeta[currentLang];
      const infoWrap = document.createElement("div");
      infoWrap.className = "source-info-wrap";

      const infoBtn = document.createElement("button");
      infoBtn.type = "button";
      infoBtn.className = "info-trigger";
      infoBtn.textContent = "i";
      infoBtn.setAttribute("aria-label", currentLang === "zh" ? `查看 ${info.title} 说明` : `${info.title} info`);

      const popover = document.createElement("div");
      popover.className = "source-popover";
      popover.setAttribute("role", "tooltip");

      const popTitle = document.createElement("strong");
      popTitle.textContent = info.title;
      const popDesc = document.createElement("div");
      popDesc.textContent = info.desc;
      const popMeta = document.createElement("div");
      popMeta.className = "source-popover-meta";
      popMeta.textContent = info.license;

      popover.appendChild(popTitle);
      popover.appendChild(popDesc);
      popover.appendChild(popMeta);

      infoBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const wasOpen = infoWrap.classList.contains("is-open");
        for (const other of document.querySelectorAll(".source-info-wrap.is-open")) {
          other.classList.remove("is-open");
        }
        if (!wasOpen) {
          infoWrap.classList.add("is-open");
        }
      });

      infoWrap.appendChild(infoBtn);
      infoWrap.appendChild(popover);
      headActions.appendChild(infoWrap);
    }

    head.appendChild(headActions);
    card.appendChild(head);

    if (item.toggles.length > 0) {
      const togglesWrap = document.createElement("div");
      togglesWrap.className = masterEnabled ? "source-toggles" : "source-toggles is-overridden";

      for (const toggle of item.toggles) {
        const row = document.createElement("div");
        row.className = "source-toggle-row";

        const left = document.createElement("div");
        left.className = "source-toggle-left";

        const catLabel = document.createElement("label");
        catLabel.className = "source-toggle-cat";
        catLabel.htmlFor = `toggle-${toggle.key}`;
        catLabel.textContent =
          currentLang === "zh"
            ? `${categoryLabel(toggle.category)}${t("source.catSearch")}`
            : `${categoryLabel(toggle.category)} ${t("source.catSearch")}`;

        const stateBadge = document.createElement("span");
        const effectiveChecked = pendingToggleChanges.has(toggle.key)
          ? (pendingToggleChanges.get(toggle.key) ?? toggle.toggle_enabled)
          : toggle.toggle_enabled;

        if (!masterEnabled) {
          stateBadge.className = "badge badge-off";
          stateBadge.textContent = t("source.masterOff");
        } else if (toggle.from_env) {
          stateBadge.className = "badge badge-warn";
          stateBadge.textContent = toggle.toggle_enabled ? t("source.envOn") : t("source.envOff");
        } else if (pendingToggleChanges.has(toggle.key)) {
          stateBadge.className = "badge badge-warn";
          stateBadge.textContent = t("source.pending");
        } else if (!effectiveChecked) {
          stateBadge.className = "badge badge-off";
          stateBadge.textContent = t("source.off");
        } else if (toggle.requires_key && !toggle.configured && !toggle.active) {
          stateBadge.className = "badge badge-warn";
          stateBadge.textContent = toggle.id === "openverse" ? t("source.anon") : t("source.missingKey");
        } else {
          stateBadge.className = "badge badge-ok";
          stateBadge.textContent = t("source.active");
        }

        left.appendChild(catLabel);
        left.appendChild(stateBadge);

        const switchInput = document.createElement("input");
        switchInput.type = "checkbox";
        switchInput.className = "switch-input";
        switchInput.id = `toggle-${toggle.key}`;
        switchInput.checked = effectiveChecked;
        switchInput.disabled = toggle.from_env;

        switchInput.addEventListener("change", () => {
          if (switchInput.checked === toggle.toggle_enabled) {
            pendingToggleChanges.delete(toggle.key);
          } else {
            pendingToggleChanges.set(toggle.key, switchInput.checked);
          }
          updateSaveTogglesButton();
          renderSourcesGrid();
        });

        row.appendChild(left);
        row.appendChild(switchInput);
        togglesWrap.appendChild(row);
      }

      card.appendChild(togglesWrap);
    }

    if (item.keyMeta) {
      const keyMeta = item.keyMeta;
      const keyBox = document.createElement("div");
      keyBox.className = "source-key-box";

      const keyHead = document.createElement("div");
      keyHead.className = "source-key-head";
      const envSpan = document.createElement("code");
      envSpan.textContent = keyMeta.envName;
      const maskedSpan = document.createElement("span");
      maskedSpan.textContent = formatKeyState(item);
      keyHead.appendChild(envSpan);
      keyHead.appendChild(maskedSpan);

      const keyRow = document.createElement("div");
      keyRow.className = "source-key-row";

      const keyInput = document.createElement("input");
      keyInput.type = "text";
      keyInput.className = "secret-input";
      keyInput.autocomplete = "off";
      keyInput.spellcheck = false;
      keyInput.placeholder = item.status.configured
        ? `••••${item.status.key_last4 ?? ""}`
        : t("source.keyPh");
      keyInput.setAttribute("aria-label", keyMeta.label);

      const saveKeyBtn = document.createElement("button");
      saveKeyBtn.type = "button";
      saveKeyBtn.className = "btn btn-secondary btn-sm";
      saveKeyBtn.textContent = t("action.saveKey");

      const clearKeyBtn = document.createElement("button");
      clearKeyBtn.type = "button";
      clearKeyBtn.className = "btn btn-ghost btn-sm";
      clearKeyBtn.textContent = t("action.clear");
      clearKeyBtn.disabled = !item.status.configured;

      const keyMsg = document.createElement("span");
      keyMsg.className = "probe-result";

      saveKeyBtn.addEventListener("click", () => {
        const val = keyInput.value.trim();
        if (!val) {
          keyMsg.className = "probe-result probe-err";
          keyMsg.textContent = t("source.enterKey");
          return;
        }
        const updates: Record<string, string> = { [keyMeta.configKey]: val };
        if (!masterEnabled && latestStatus) {
          const nextDisabled = new Set(latestStatus.auto_test?.disabled_sources ?? []);
          nextDisabled.delete(item.id);
          const joined = Array.from(nextDisabled).sort().join(",");
          updates["disabled_sources"] = joined;
          updates["auto_test_disabled_sources"] = joined;
        }
        void saveConfigPayload(updates, keyMsg, saveKeyBtn).then((ok) => {
          if (ok) {
            keyInput.value = "";
          }
        });
      });

      clearKeyBtn.addEventListener("click", () => {
        void saveConfigPayload({ [keyMeta.configKey]: "" }, keyMsg, clearKeyBtn);
      });

      keyRow.appendChild(keyInput);
      keyRow.appendChild(saveKeyBtn);
      keyRow.appendChild(clearKeyBtn);

      keyBox.appendChild(keyHead);
      keyBox.appendChild(keyRow);
      keyBox.appendChild(keyMsg);
      card.appendChild(keyBox);
    } else {
      const keyless = document.createElement("div");
      keyless.className = "source-keyless-note";
      const leftNote = document.createElement("span");
      leftNote.textContent = t("source.keylessNote");
      keyless.appendChild(leftNote);
      card.appendChild(keyless);
    }

    const foot = document.createElement("div");
    foot.className = "source-card-foot";

    const probeOutput = document.createElement("span");
    const cached = probeCache.get(item.id);
    if (cached) {
      probeOutput.className = `probe-result ${cached.ok ? "probe-ok" : "probe-err"}`;
      probeOutput.textContent = formatProbeEntry(cached);
    } else {
      probeOutput.className = "probe-result";
      probeOutput.textContent = "";
    }

    const probeBtn = document.createElement("button");
    probeBtn.type = "button";
    probeBtn.className = "btn btn-secondary btn-sm";
    probeBtn.textContent = t("action.probe");
    probeBtn.disabled = false;
    probeBtn.addEventListener("click", () => {
      void runProbe(item.id, probeBtn, probeOutput);
    });

    foot.appendChild(probeOutput);
    foot.appendChild(probeBtn);
    card.appendChild(foot);

    grid.appendChild(card);
  }
}

function updateAgentJsonPreview(): void {
  const endpointInput = getRequiredElement<HTMLInputElement>("mcp-endpoint-input");
  const tokenInput = getRequiredElement<HTMLInputElement>("mcp-token-field");
  const pre = getRequiredElement<HTMLPreElement>("agent-json-pre");

  const endpointUrl = endpointInput.value.trim() || `${window.location.origin}/mcp`;
  const token = tokenInput.value.trim();

  const serverEntry: Record<string, unknown> = {
    type: "streamable-http",
    url: endpointUrl
  };
  if (token) {
    serverEntry["headers"] = {
      Authorization: `Bearer ${token}`
    };
  }

  pre.textContent = JSON.stringify(
    {
      mcpServers: {
        "media-scout": serverEntry
      }
    },
    null,
    2
  );
}

function formatExpiry(expiresAt: number): string {
  if (!expiresAt) {
    return currentLang === "zh" ? "永久" : "Permanent";
  }
  const remaining = expiresAt - Math.floor(Date.now() / 1000);
  if (remaining <= 0) {
    return currentLang === "zh" ? "即将过期" : "Expiring";
  }
  if (remaining < 3600) {
    const mins = Math.ceil(remaining / 60);
    return currentLang === "zh" ? `约 ${mins} 分钟` : `~${mins}m left`;
  }
  return new Date(expiresAt * 1000).toLocaleString(currentLang === "zh" ? "zh-CN" : "en-US");
}

function renderBlacklistTable(entries: readonly BlacklistEntry[]): void {
  const tbody = getRequiredElement<HTMLTableSectionElement>("blacklist-tbody");
  tbody.replaceChildren();
  getRequiredElement<HTMLElement>("blacklist-count-badge").textContent =
    currentLang === "zh" ? `${entries.length} 条记录` : `${entries.length} entries`;

  if (entries.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = t("sec.emptyBlacklist");
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const item of entries) {
    const tr = document.createElement("tr");

    const tdIp = document.createElement("td");
    const code = document.createElement("code");
    code.textContent = item.ip;
    tdIp.appendChild(code);

    const tdSource = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `badge ${item.source === "auto_bruteforce" ? "badge-warn" : "badge-off"}`;
    badge.textContent = item.source === "auto_bruteforce" ? t("sec.srcAuto") : t("sec.srcManual");
    tdSource.appendChild(badge);

    const tdReason = document.createElement("td");
    tdReason.textContent = item.reason || "-";

    const tdExpires = document.createElement("td");
    tdExpires.textContent = formatExpiry(item.expires_at);

    const tdAction = document.createElement("td");
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-ghost btn-sm";
    removeBtn.textContent = t("action.unban");
    removeBtn.addEventListener("click", () => {
      void removeBlacklistIp(item.ip);
    });
    tdAction.appendChild(removeBtn);

    tr.appendChild(tdIp);
    tr.appendChild(tdSource);
    tr.appendChild(tdReason);
    tr.appendChild(tdExpires);
    tr.appendChild(tdAction);
    tbody.appendChild(tr);
  }
}

async function runProbe(source: string, button: HTMLButtonElement, output: HTMLSpanElement): Promise<void> {
  button.disabled = true;
  output.className = "probe-result";
  output.textContent = t("action.probing");

  try {
    const res = await fetchJsonWithTimeout<ProbeResponse>("/admin/api/test", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ source })
    });
    if (res.ok && res.data.ok) {
      const entry: ProbeCacheEntry = {
        ok: true,
        results: res.data.results ?? 0,
        latencyMs: res.data.latency_ms ?? 0
      };
      probeCache.set(source, entry);
      output.className = "probe-result probe-ok";
      output.textContent = formatProbeEntry(entry);
    } else {
      const entry: ProbeCacheEntry = {
        ok: false,
        error: res.data.error ?? `HTTP ${res.status}`
      };
      probeCache.set(source, entry);
      output.className = "probe-result probe-err";
      output.textContent = formatProbeEntry(entry);
    }
  } catch (err: unknown) {
    const entry: ProbeCacheEntry = {
      ok: false,
      error: err instanceof Error ? err.message : undefined
    };
    probeCache.set(source, entry);
    output.className = "probe-result probe-err";
    output.textContent = formatProbeEntry(entry);
  } finally {
    button.disabled = false;
  }
}

function populateMcpAuthPanel(data: StatusResponse): void {
  const endpointInput = getRequiredElement<HTMLInputElement>("mcp-endpoint-input");
  const tokenField = getRequiredElement<HTMLInputElement>("mcp-token-field");
  const oauthIdField = getRequiredElement<HTMLInputElement>("oauth-client-id-field");
  const oauthSecretField = getRequiredElement<HTMLInputElement>("oauth-client-secret-field");

  const storedEndpoint = localStorage.getItem(ENDPOINT_STORAGE_KEY);
  endpointInput.value = storedEndpoint || data.mcp_url || `${window.location.origin}/mcp`;

  tokenField.value = data.mcp_auth.token;
  tokenField.readOnly = data.mcp_auth.token_from_env;
  getRequiredElement<HTMLButtonElement>("gen-mcp-token-btn").disabled = data.mcp_auth.token_from_env;

  oauthIdField.value = data.mcp_auth.oauth_client_id;
  oauthSecretField.value = data.mcp_auth.oauth_client_secret;
  oauthIdField.readOnly = data.mcp_auth.oauth_from_env;
  oauthSecretField.readOnly = data.mcp_auth.oauth_from_env;
  getRequiredElement<HTMLButtonElement>("gen-oauth-id-btn").disabled = data.mcp_auth.oauth_from_env;
  getRequiredElement<HTMLButtonElement>("gen-oauth-secret-btn").disabled = data.mcp_auth.oauth_from_env;

  updateAgentJsonPreview();
}

function populateSecurityPanel(data: StatusResponse): void {
  getRequiredElement<HTMLElement>("client-ip-hint").textContent =
    currentLang === "zh" ? `当前 IP：${data.security.client_ip}` : `Client IP: ${data.security.client_ip}`;
  getRequiredElement<HTMLInputElement>("security_block_crawlers").checked = data.security.policy.block_crawlers;
  getRequiredElement<HTMLInputElement>("security_rate_limit_enabled").checked =
    data.security.policy.rate_limit_enabled;
  getRequiredElement<HTMLInputElement>("security_rate_limit_rpm").value = String(
    data.security.policy.rate_limit_rpm
  );
  getRequiredElement<HTMLInputElement>("security_bruteforce_enabled").checked =
    data.security.policy.bruteforce_enabled;
  getRequiredElement<HTMLInputElement>("security_bruteforce_max_failures").value = String(
    data.security.policy.bruteforce_max_failures
  );
  getRequiredElement<HTMLInputElement>("security_bruteforce_ban_sec").value = String(
    data.security.policy.bruteforce_ban_sec
  );
  renderBlacklistTable(data.security.blacklist);
}

function populateAccountAndSystemPanel(data: StatusResponse, session: SessionResponse | null): void {
  const hint = getRequiredElement<HTMLElement>("account-hint");
  const modeBadge = getRequiredElement<HTMLElement>("account-mode-badge");
  const curWrap = getRequiredElement<HTMLElement>("current-pass-wrap");
  const userField = getRequiredElement<HTMLInputElement>("account-username");
  const passField = getRequiredElement<HTMLInputElement>("account-password");
  const curPassField = getRequiredElement<HTMLInputElement>("account-current-password");
  const saveBtn = getRequiredElement<HTMLButtonElement>("save-account-btn");

  getRequiredElement<HTMLElement>("sys-service").textContent = data.service;
  getRequiredElement<HTMLElement>("sys-version").textContent = `v${data.version}`;
  getRequiredElement<HTMLElement>("sys-auth-mode").textContent = session?.auth_mode === "password" ? t("sys.authModePassword") : (session?.auth_mode ?? "-");
  getRequiredElement<HTMLElement>("sys-client-ip").textContent = data.security.client_ip;
  getRequiredElement<HTMLButtonElement>("sys-logout-btn").hidden = !data.admin_account.configured;

  if (data.admin_account.from_env) {
    modeBadge.className = "badge badge-warn";
    modeBadge.textContent = t("sys.envManaged");
    hint.textContent =
      currentLang === "zh"
        ? `当前管理员账号（${data.admin_account.username ?? ""}）由环境变量托管，请在部署配置中修改。`
        : `Admin account (${data.admin_account.username ?? ""}) is managed via environment variables.`;
    curWrap.hidden = true;
    userField.value = data.admin_account.username ?? "";
    userField.readOnly = true;
    passField.readOnly = true;
    saveBtn.disabled = true;
    return;
  }

  modeBadge.className = data.admin_account.configured ? "badge badge-ok" : "badge badge-off";
  modeBadge.textContent = data.admin_account.configured
    ? (currentLang === "zh" ? "已配置" : "Configured")
    : (currentLang === "zh" ? "未配置" : "Unset");
  hint.textContent = t("sys.accountHint");
  userField.readOnly = false;
  passField.readOnly = false;
  saveBtn.disabled = false;
  userField.value = data.admin_account.username ?? "";
  passField.value = "";
  curPassField.value = "";
  curWrap.hidden = !data.admin_account.configured;
}

function updateAuthShell(session: SessionResponse): void {
  const authGate = getRequiredElement<HTMLElement>("auth-gate");
  const mainPanels = getRequiredElement<HTMLElement>("main-panels");
  const tabNav = getRequiredElement<HTMLElement>("tab-nav");
  const heading = getRequiredElement<HTMLElement>("auth-heading");
  const modeHint = getRequiredElement<HTMLElement>("auth-mode-hint");
  const loginForm = getRequiredElement<HTMLFormElement>("password-login-form");
  const setupForm = getRequiredElement<HTMLFormElement>("setup-admin-form");
  const logoutBtn = getRequiredElement<HTMLButtonElement>("logout-btn");
  const refreshBtn = getRequiredElement<HTMLButtonElement>("header-refresh-btn");

  authGate.hidden = session.authenticated;
  mainPanels.hidden = !session.authenticated;
  tabNav.hidden = !session.authenticated;
  refreshBtn.hidden = !session.authenticated;
  logoutBtn.hidden = !session.authenticated;

  if (session.needs_setup) {
    heading.textContent = t("auth.setupTitle");
    loginForm.hidden = true;
    setupForm.hidden = false;
    modeHint.textContent = t("auth.setupHint");
  } else {
    heading.textContent = t("auth.loginTitle");
    loginForm.hidden = false;
    setupForm.hidden = true;
    modeHint.textContent = t("auth.loginHint");
  }
}


function updateAutoTestMeta(data: StatusResponse): void {
  const select = (getRequiredElement("auto-test-interval-select") as unknown as HTMLSelectElement);
  const metaEl = getRequiredElement<HTMLElement>("auto-test-meta");
  const interval = data.auto_test?.interval_sec ?? 21600;
  select.value = String(interval);

  const summary = data.auto_test?.last_summary;
  if (!summary || !summary.ran_at) {
    metaEl.hidden = true;
    metaEl.textContent = "";
    return;
  }
  metaEl.hidden = false;
  const timeText = new Date(summary.ran_at * 1000).toLocaleString(currentLang === "zh" ? "zh-CN" : "en-US");
  const modeText =
    summary.mode === "auto"
      ? (currentLang === "zh" ? "自动测试" : "Auto-test")
      : (currentLang === "zh" ? "一键测试" : "Manual test");
  const passed = summary.passed ?? 0;
  const failed = summary.failed ?? 0;
  const skipped = summary.skipped ?? 0;
  metaEl.textContent =
    currentLang === "zh"
      ? `上次${modeText}：${timeText} · 通过 ${passed}（已启用），失败 ${failed}（已关闭），跳过 ${skipped}`
      : `Last ${modeText}: ${timeText} · ${passed} passed (enabled), ${failed} failed (disabled), ${skipped} skipped`;
}

async function toggleCardMasterSwitch(
  sourceId: string,
  enabled: boolean,
  checkbox: HTMLInputElement
): Promise<void> {
  if (!latestStatus) {
    return;
  }
  const currentSet = new Set(
    latestStatus.auto_test?.disabled_sources ??
      Object.entries(latestStatus.sources)
        .filter(([, entry]) => entry.master_enabled === false || entry.auto_test_enabled === false)
        .map(([id]) => id)
  );
  if (enabled) {
    currentSet.delete(sourceId);
  } else {
    currentSet.add(sourceId);
  }
  const joined = Array.from(currentSet).sort().join(",");
  checkbox.disabled = true;
  const msgEl = getRequiredElement<HTMLElement>("toggles-save-msg");
  try {
    const res = await fetchJsonWithTimeout<{ status?: string; error?: string }>("/admin/api/config", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        keys: {
          disabled_sources: joined,
          auto_test_disabled_sources: joined
        }
      })
    });
    if (!res.ok) {
      checkbox.checked = !enabled;
      setBanner(msgEl, res.data.error ?? `HTTP ${res.status}`, "err");
      return;
    }
    await loadStatus();
  } catch (err: unknown) {
    checkbox.checked = !enabled;
    setBanner(msgEl, err instanceof Error ? err.message : t("msg.reqFailed"), "err");
  } finally {
    checkbox.disabled = false;
  }
}

async function runBatchTestAll(): Promise<void> {
  const btn = getRequiredElement<HTMLButtonElement>("test-all-btn");
  const msgEl = getRequiredElement<HTMLElement>("toggles-save-msg");
  btn.disabled = true;
  btn.textContent = t("action.testingAll");
  setBanner(msgEl, t("action.testingAll"), "neutral");

  try {
    const res = await fetchJsonWithTimeout<{
      ok?: boolean;
      error?: string;
      ran_at?: number;
      duration_ms?: number;
      passed?: number;
      failed?: number;
      skipped?: number;
      results?: Array<{
        source: string;
        ok: boolean;
        status: "passed" | "failed" | "skipped";
        latency_ms: number;
        results: number;
        error?: string;
      }>;
    }>("/admin/api/test-all", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" })
    });

    if (!res.ok || !res.data.ok) {
      setBanner(msgEl, res.data.error ?? `HTTP ${res.status}`, "err");
      return;
    }

    for (const item of res.data.results ?? []) {
      if (item.status === "skipped") {
        probeCache.delete(item.source);
      } else {
        probeCache.set(item.source, {
          ok: item.ok,
          latencyMs: item.latency_ms,
          results: item.results,
          error: item.error
        });
      }
    }

    const passed = res.data.passed ?? 0;
    const failed = res.data.failed ?? 0;
    const skipped = res.data.skipped ?? 0;
    const durSec = ((res.data.duration_ms ?? 0) / 1000).toFixed(1);
    setBanner(
      msgEl,
      currentLang === "zh"
        ? `全量测试完成 (${durSec}s)：通过 ${passed} 个（已启用），失败 ${failed} 个（已自动关闭），跳过 ${skipped} 个`
        : `Batch test done (${durSec}s): ${passed} passed (enabled), ${failed} failed (disabled), ${skipped} skipped`,
      "ok"
    );
    await loadStatus();
  } catch (err: unknown) {
    setBanner(msgEl, err instanceof Error ? err.message : t("msg.reqFailed"), "err");
  } finally {
    btn.disabled = false;
    btn.textContent = t("action.testAll");
  }
}

async function loadStatus(): Promise<void> {
  const banner = getRequiredElement<HTMLElement>("status-banner");
  const serviceMeta = getRequiredElement<HTMLElement>("service-meta");

  setBanner(banner, "", "neutral");
  try {
    const sessRes = await fetchJsonWithTimeout<SessionResponse & ErrorResponse>("/admin/api/session", {
      headers: authHeaders()
    });
    if (!sessRes.ok) {
      serviceMeta.textContent = `(${sessRes.status})`;
      setBanner(banner, sessRes.data.error ?? t("msg.accessDenied"), "err");
      getRequiredElement<HTMLElement>("auth-gate").hidden = false;
      getRequiredElement<HTMLElement>("main-panels").hidden = true;
      getRequiredElement<HTMLElement>("tab-nav").hidden = true;
      return;
    }

    latestSession = sessRes.data;
    updateAuthShell(sessRes.data);
    if (!sessRes.data.authenticated) {
      serviceMeta.textContent = t("msg.loggedOut");
      setBanner(banner, "", "neutral");
      return;
    }

    const res = await fetchJsonWithTimeout<StatusResponse & ErrorResponse>("/admin/api/status", {
      headers: authHeaders()
    });
    if (!res.ok) {
      serviceMeta.textContent = `HTTP ${res.status}`;
      setGlobalBanner(res.data.error ?? t("msg.loadFailed"), "err");
      return;
    }

    latestStatus = res.data;
    pendingToggleChanges.clear();
    updateSaveTogglesButton();

    serviceMeta.textContent = `v${res.data.version}`;
    updateKpis(res.data);
    updateAutoTestMeta(res.data);
    renderSourcesGrid();
    populateMcpAuthPanel(res.data);
    populateSecurityPanel(res.data);
    populateAccountAndSystemPanel(res.data, latestSession);
    setGlobalBanner("", "none");
    setBanner(banner, "", "neutral");
  } catch (err: unknown) {
    serviceMeta.textContent = t("msg.offline");
    setBanner(banner, err instanceof Error ? err.message : t("msg.connFailed"), "err");
  }
}

async function saveConfigPayload(
  updates: Record<string, string | boolean | number>,
  msgEl: HTMLElement,
  button: HTMLButtonElement
): Promise<boolean> {
  button.disabled = true;
  msgEl.textContent = t("msg.saving");
  msgEl.className = msgEl.classList.contains("probe-result") ? "probe-result" : "banner";
  try {
    const res = await fetchJsonWithTimeout<{ status?: string; error?: string }>("/admin/api/config", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ keys: updates })
    });
    if (!res.ok) {
      const errText = res.data.error ?? `HTTP ${res.status}`;
      if (msgEl.classList.contains("probe-result")) {
        msgEl.className = "probe-result probe-err";
        msgEl.textContent = errText;
      } else {
        setBanner(msgEl, errText, "err");
      }
      return false;
    }
    if (msgEl.classList.contains("probe-result")) {
      msgEl.className = "probe-result probe-ok";
      msgEl.textContent = t("msg.saved");
    } else {
      setBanner(msgEl, t("msg.saved"), "ok");
    }
    await loadStatus();
    return true;
  } catch (err: unknown) {
    const errText = err instanceof Error ? err.message : t("msg.reqFailed");
    if (msgEl.classList.contains("probe-result")) {
      msgEl.className = "probe-result probe-err";
      msgEl.textContent = errText;
    } else {
      setBanner(msgEl, errText, "err");
    }
    return false;
  } finally {
    button.disabled = false;
  }
}

async function saveMcpAuthConfig(updates: Record<string, string>): Promise<void> {
  const msgEl = getRequiredElement<HTMLElement>("auth-save-msg");
  const saveBtn = getRequiredElement<HTMLButtonElement>("save-auth-btn");
  await saveConfigPayload(updates, msgEl, saveBtn);
}

async function removeBlacklistIp(ip: string): Promise<void> {
  const msgEl = getRequiredElement<HTMLElement>("blacklist-msg");
  try {
    const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
      "/admin/api/security/blacklist",
      {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ ip })
      }
    );
    if (!res.ok) {
      setBanner(msgEl, res.data.error ?? `HTTP ${res.status}`, "err");
      return;
    }
    setBanner(msgEl, currentLang === "zh" ? `已解封 ${ip}` : `Unbanned ${ip}`, "ok");
    await loadStatus();
  } catch (err: unknown) {
    setBanner(msgEl, err instanceof Error ? err.message : t("msg.reqFailed"), "err");
  }
}

async function performLogout(): Promise<void> {
  await fetchJsonWithTimeout<{ ok?: boolean }>("/admin/api/logout", { method: "POST" });
  await loadStatus();
}

function init(): void {
  getRequiredElement<HTMLButtonElement>("lang-toggle-btn").addEventListener("click", () => {
    currentLang = currentLang === "zh" ? "en" : "zh";
    localStorage.setItem(LANG_STORAGE_KEY, currentLang);
    applyTranslations();
  });

  document.addEventListener("click", () => {
    for (const openWrap of document.querySelectorAll(".source-info-wrap.is-open")) {
      openWrap.classList.remove("is-open");
    }
  });

  for (const id of VALID_TABS) {
    getRequiredElement<HTMLButtonElement>(`tab-btn-${id}`).addEventListener("click", () => {
      switchTab(id);
    });
  }
  window.addEventListener("hashchange", () => {
    switchTab(readInitialTabFromHash(), false);
  });
  switchTab(readInitialTabFromHash(), false);

  for (const chip of document.querySelectorAll<HTMLButtonElement>(".chip[data-filter]")) {
    chip.addEventListener("click", () => {
      const nextFilter = chip.dataset["filter"] as FilterKind | undefined;
      if (!nextFilter) {
        return;
      }
      activeFilter = nextFilter;
      for (const other of document.querySelectorAll<HTMLButtonElement>(".chip[data-filter]")) {
        other.classList.toggle("is-active", other === chip);
      }
      renderSourcesGrid();
    });
  }

  const searchInput = getRequiredElement<HTMLInputElement>("source-search-input");
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim();
    renderSourcesGrid();
  });

  getRequiredElement<HTMLButtonElement>("test-all-btn").addEventListener("click", () => {
    void runBatchTestAll();
  });

  const autoIntervalSelect = (getRequiredElement("auto-test-interval-select") as unknown as HTMLSelectElement);
  autoIntervalSelect.addEventListener("change", () => {
    const msgEl = getRequiredElement<HTMLElement>("toggles-save-msg");
    const testBtn = getRequiredElement<HTMLButtonElement>("test-all-btn");
    void saveConfigPayload(
      { auto_test_interval_sec: Number.parseInt(autoIntervalSelect.value, 10) || 0 },
      msgEl,
      testBtn
    );
  });

  getRequiredElement<HTMLButtonElement>("save-toggles-btn").addEventListener("click", () => {
    const msgEl = getRequiredElement<HTMLElement>("toggles-save-msg");
    const btn = getRequiredElement<HTMLButtonElement>("save-toggles-btn");
    if (pendingToggleChanges.size === 0) {
      return;
    }
    const updates: Record<string, boolean> = {};
    for (const [key, val] of pendingToggleChanges.entries()) {
      updates[key] = val;
    }
    void saveConfigPayload(updates, msgEl, btn);
  });

  getRequiredElement<HTMLButtonElement>("header-refresh-btn").addEventListener("click", () => {
    void loadStatus();
  });
  getRequiredElement<HTMLButtonElement>("logout-btn").addEventListener("click", () => {
    void performLogout();
  });
  getRequiredElement<HTMLButtonElement>("sys-logout-btn").addEventListener("click", () => {
    void performLogout();
  });

  getRequiredElement<HTMLFormElement>("password-login-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const btn = getRequiredElement<HTMLButtonElement>("login-submit-btn");
      const banner = getRequiredElement<HTMLElement>("status-banner");
      const username = getRequiredElement<HTMLInputElement>("login-username").value.trim();
      const password = getRequiredElement<HTMLInputElement>("login-password").value;
      btn.disabled = true;
      try {
        const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>("/admin/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password })
        });
        if (!res.ok) {
          setBanner(banner, res.data.error ?? `HTTP ${res.status}`, "err");
          return;
        }
        getRequiredElement<HTMLInputElement>("login-password").value = "";
        await loadStatus();
      } catch (err: unknown) {
        setBanner(banner, err instanceof Error ? err.message : t("msg.reqFailed"), "err");
      } finally {
        btn.disabled = false;
      }
    })();
  });

  getRequiredElement<HTMLFormElement>("setup-admin-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const btn = getRequiredElement<HTMLButtonElement>("setup-submit-btn");
      const banner = getRequiredElement<HTMLElement>("status-banner");
      const username = getRequiredElement<HTMLInputElement>("setup-username").value.trim();
      const password = getRequiredElement<HTMLInputElement>("setup-password").value;
      btn.disabled = true;
      try {
        const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>("/admin/api/setup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password })
        });
        if (!res.ok) {
          setBanner(banner, res.data.error ?? `HTTP ${res.status}`, "err");
          return;
        }
        getRequiredElement<HTMLInputElement>("setup-password").value = "";
        await loadStatus();
      } catch (err: unknown) {
        setBanner(banner, err instanceof Error ? err.message : t("msg.reqFailed"), "err");
      } finally {
        btn.disabled = false;
      }
    })();
  });

  const endpointInput = getRequiredElement<HTMLInputElement>("mcp-endpoint-input");
  const mcpTokenField = getRequiredElement<HTMLInputElement>("mcp-token-field");
  const oauthIdField = getRequiredElement<HTMLInputElement>("oauth-client-id-field");
  const oauthSecretField = getRequiredElement<HTMLInputElement>("oauth-client-secret-field");

  endpointInput.addEventListener("input", () => {
    const val = endpointInput.value.trim();
    if (val) {
      localStorage.setItem(ENDPOINT_STORAGE_KEY, val);
    } else {
      localStorage.removeItem(ENDPOINT_STORAGE_KEY);
    }
    updateAgentJsonPreview();
  });
  mcpTokenField.addEventListener("input", updateAgentJsonPreview);

  getRequiredElement<HTMLButtonElement>("gen-mcp-token-btn").addEventListener("click", () => {
    mcpTokenField.value = generateSecret(24);
    updateAgentJsonPreview();
  });
  getRequiredElement<HTMLButtonElement>("gen-oauth-id-btn").addEventListener("click", () => {
    oauthIdField.value = generateSecret(16, "ms_");
  });
  getRequiredElement<HTMLButtonElement>("gen-oauth-secret-btn").addEventListener("click", () => {
    oauthSecretField.value = generateSecret(30);
  });

  const copyEndpointBtn = getRequiredElement<HTMLButtonElement>("copy-endpoint-btn");
  copyEndpointBtn.addEventListener("click", () => {
    void copyText(endpointInput.value.trim() || `${window.location.origin}/mcp`, copyEndpointBtn);
  });
  const copyTokenBtn = getRequiredElement<HTMLButtonElement>("copy-mcp-token-btn");
  copyTokenBtn.addEventListener("click", () => {
    void copyText(mcpTokenField.value.trim(), copyTokenBtn);
  });
  const copyOauthIdBtn = getRequiredElement<HTMLButtonElement>("copy-oauth-id-btn");
  copyOauthIdBtn.addEventListener("click", () => {
    void copyText(oauthIdField.value.trim(), copyOauthIdBtn);
  });
  const copyOauthSecretBtn = getRequiredElement<HTMLButtonElement>("copy-oauth-secret-btn");
  copyOauthSecretBtn.addEventListener("click", () => {
    void copyText(oauthSecretField.value.trim(), copyOauthSecretBtn);
  });
  const copyAgentJsonBtn = getRequiredElement<HTMLButtonElement>("copy-agent-json-btn");
  copyAgentJsonBtn.addEventListener("click", () => {
    const text = getRequiredElement<HTMLPreElement>("agent-json-pre").textContent ?? "";
    void copyText(text, copyAgentJsonBtn);
  });

  getRequiredElement<HTMLFormElement>("mcp-auth-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const updates: Record<string, string> = {};
    if (!mcpTokenField.readOnly) {
      updates["mcp_auth_token"] = mcpTokenField.value.trim();
    }
    if (!oauthIdField.readOnly) {
      updates["oauth_client_id"] = oauthIdField.value.trim();
    }
    if (!oauthSecretField.readOnly) {
      updates["oauth_client_secret"] = oauthSecretField.value.trim();
    }
    if (Object.keys(updates).length === 0) {
      setBanner(getRequiredElement<HTMLElement>("auth-save-msg"), t("msg.managedByEnv"), "warn");
      return;
    }
    void saveMcpAuthConfig(updates);
  });

  getRequiredElement<HTMLButtonElement>("clear-oauth-btn").addEventListener("click", () => {
    if (oauthIdField.readOnly || oauthSecretField.readOnly) {
      setBanner(getRequiredElement<HTMLElement>("auth-save-msg"), t("msg.managedByEnv"), "warn");
      return;
    }
    oauthIdField.value = "";
    oauthSecretField.value = "";
    void saveMcpAuthConfig({ oauth_client_id: "", oauth_client_secret: "" });
  });

  getRequiredElement<HTMLFormElement>("security-policy-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const updates = {
      security_block_crawlers: getRequiredElement<HTMLInputElement>("security_block_crawlers").checked,
      security_rate_limit_enabled: getRequiredElement<HTMLInputElement>("security_rate_limit_enabled").checked,
      security_rate_limit_rpm: Number.parseInt(
        getRequiredElement<HTMLInputElement>("security_rate_limit_rpm").value || "120",
        10
      ),
      security_bruteforce_enabled: getRequiredElement<HTMLInputElement>("security_bruteforce_enabled").checked,
      security_bruteforce_max_failures: Number.parseInt(
        getRequiredElement<HTMLInputElement>("security_bruteforce_max_failures").value || "5",
        10
      ),
      security_bruteforce_ban_sec: Number.parseInt(
        getRequiredElement<HTMLInputElement>("security_bruteforce_ban_sec").value || "1800",
        10
      )
    };
    void saveConfigPayload(
      updates,
      getRequiredElement<HTMLElement>("security-save-msg"),
      getRequiredElement<HTMLButtonElement>("save-security-btn")
    );
  });

  getRequiredElement<HTMLFormElement>("blacklist-add-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const btn = getRequiredElement<HTMLButtonElement>("add-blacklist-btn");
      const msgEl = getRequiredElement<HTMLElement>("blacklist-msg");
      const ip = getRequiredElement<HTMLInputElement>("blacklist-ip-input").value.trim();
      const reason = getRequiredElement<HTMLInputElement>("blacklist-reason-input").value.trim();
      const ttlEl = document.getElementById("blacklist-ttl-select");
      const ttl = Number.parseInt(ttlEl instanceof HTMLSelectElement ? ttlEl.value : "0", 10);
      btn.disabled = true;
      try {
        const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
          "/admin/api/security/blacklist",
          {
            method: "POST",
            headers: authHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ ip, reason, ttl_seconds: ttl })
          }
        );
        if (!res.ok) {
          setBanner(msgEl, res.data.error ?? `HTTP ${res.status}`, "err");
          return;
        }
        getRequiredElement<HTMLInputElement>("blacklist-ip-input").value = "";
        getRequiredElement<HTMLInputElement>("blacklist-reason-input").value = "";
        setBanner(msgEl, currentLang === "zh" ? `已加入黑名单：${ip}` : `Added ${ip}`, "ok");
        await loadStatus();
      } catch (err: unknown) {
        setBanner(msgEl, err instanceof Error ? err.message : t("msg.reqFailed"), "err");
      } finally {
        btn.disabled = false;
      }
    })();
  });

  getRequiredElement<HTMLFormElement>("account-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const btn = getRequiredElement<HTMLButtonElement>("save-account-btn");
      const msgEl = getRequiredElement<HTMLElement>("account-msg");
      const current_password = getRequiredElement<HTMLInputElement>("account-current-password").value;
      const username = getRequiredElement<HTMLInputElement>("account-username").value.trim();
      const password = getRequiredElement<HTMLInputElement>("account-password").value;
      btn.disabled = true;
      try {
        const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>("/admin/api/account", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ current_password, username, password })
        });
        if (!res.ok) {
          setBanner(msgEl, res.data.error ?? `HTTP ${res.status}`, "err");
          return;
        }
        setBanner(msgEl, currentLang === "zh" ? `已更新管理员账号 ${username}` : `Updated admin ${username}`, "ok");
        await loadStatus();
      } catch (err: unknown) {
        setBanner(msgEl, err instanceof Error ? err.message : t("msg.reqFailed"), "err");
      } finally {
        btn.disabled = false;
      }
    })();
  });

  applyTranslations();
  updateAgentJsonPreview();
  void loadStatus();
}

init();
