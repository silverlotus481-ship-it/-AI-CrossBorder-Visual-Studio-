import type { AspectRatio, ReferenceRole, ShotCategory } from './types';

export const PLATFORMS = [
  { value: 'Amazon', label: 'Amazon 亚马逊' },
  { value: 'Shopify', label: 'Shopify 独立站' },
  { value: 'TikTok Shop', label: 'TikTok Shop' },
  { value: 'Shopee', label: 'Shopee / Lazada' },
  { value: 'Temu / Shein', label: 'Temu / Shein' },
  { value: 'Rakuten', label: '乐天 / 日本站' },
];

export const LANGUAGES = [
  { value: 'en', label: 'English (欧美站首选)', short: 'EN' },
  { value: 'zh', label: '简体中文', short: '中文' },
  { value: 'ja', label: '日本語 (日本站)', short: 'JA' },
  { value: 'de', label: 'Deutsch (德国站)', short: 'DE' },
  { value: 'es', label: 'Español (西班牙/拉美)', short: 'ES' },
  { value: 'fr', label: 'Français (法国站)', short: 'FR' },
];

export const BRAND_TONES = [
  'Clean Modern Commercial（现代欧美极简商业风）',
  'Warm Cozy Home Lifestyle（温馨家居自然光生活方式）',
  'Premium Tech Minimalist（高级科技感暗调/冷调）',
  'Luxury Editorial Studio（轻奢杂志棚拍质感）',
  'Outdoor Active Adventure（户外活力自然场景）',
  'Japanese Muji Soft Aesthetic（日系清透柔和风）',
];

export const ASPECT_RATIOS: Array<{
  value: AspectRatio;
  label: string;
  desc: string;
  cssRatio: string;
}> = [
  { value: '1:1', label: '1:1 方图', desc: 'Amazon 主图/副图', cssRatio: '1 / 1' },
  { value: '3:4', label: '3:4 竖图', desc: '移动端/TikTok/瀑布流', cssRatio: '3 / 4' },
  { value: '4:3', label: '4:3 横图', desc: '场景展示/详情页', cssRatio: '4 / 3' },
  { value: '16:9', label: '16:9 宽屏', desc: 'A+ 横幅/品牌页', cssRatio: '16 / 9' },
];

export const SHOT_CATEGORIES: Record<
  ShotCategory,
  {
    label: string;
    short: string;
    badgeClass: string;
    desc: string;
  }
> = {
  scene: {
    label: '场景图',
    short: '场景',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    desc: '真实海外生活使用环境与光影氛围',
  },
  selling_point: {
    label: '卖点介绍图',
    short: '卖点',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    desc: '突出核心功能卖点与目标语言排版文案',
  },
  dimension: {
    label: '尺寸规格图',
    short: '尺寸',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    desc: '精准标注长宽高与规格参数箭头',
  },
  detail: {
    label: '工艺细节图',
    short: '细节',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    desc: '微距特写展现材质、做工与核心结构',
  },
  usage: {
    label: 'A+ 品牌横幅',
    short: '横幅',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    desc: '适合详情页/品牌故事的宽幅组合视觉',
  },
};

export const REFERENCE_ROLES: Record<ReferenceRole, string> = {
  front: '正面主图',
  side: '侧面视角',
  back: '背面视角',
  detail: '局部细节',
  accessory: '配件全家福',
  other: '其他参考',
};

export const QUICK_EDIT_SUGGESTIONS = [
  '把背景桌面换成浅色天然大理石质感，整体光线更通透明亮',
  '适当放大产品主体占比，让产品更居中突出',
  '优化画面里的英文卖点排版，字体更清晰高级、对比度更高',
  '把背景色调调暖一点，增加柔和自然窗光和真实投影',
  '去掉画面周围多余的杂物装饰，让构图更干净高级',
  '保持产品完全不变，将背景替换为现代简约欧美客厅环境',
];
