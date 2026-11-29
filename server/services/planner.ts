import type {
  AppSettings,
  AspectRatio,
  DimensionsSpec,
  PlanRequestConfig,
  Project,
  ReferenceImage,
  ShotCategory,
} from '../types.js';
import { callTextCompletion } from './chatgpt2api.js';

export interface PlannedShotDraft {
  title: string;
  category: ShotCategory;
  aspectRatio: AspectRatio;
  copyHeadline: string;
  copySubtext: string;
  prompt: string;
  referenceImageIds: string[];
}

type CategoryProfileId =
  | 'shoe_storage'
  | 'kitchen_storage'
  | 'home_bath_storage'
  | 'large_furniture'
  | 'small_appliance_tech'
  | 'general_product';

const LANGUAGE_LABELS: Record<
  string,
  { name: string; native: string; instruction: string }
> = {
  en: {
    name: 'English',
    native: 'English',
    instruction:
      'All visible text, headings, badges, and icon labels MUST be written in crisp, natural, error-free US English.',
  },
  zh: {
    name: 'Chinese (Simplified)',
    native: '简体中文',
    instruction:
      'All visible text, headings, badges, and icon labels MUST be written in clean, modern Simplified Chinese (简体中文).',
  },
  ja: {
    name: 'Japanese',
    native: '日本語',
    instruction:
      'All visible text, headings, badges, and icon labels MUST be written in natural commercial Japanese (日本語) suitable for Amazon Japan / Rakuten.',
  },
  de: {
    name: 'German',
    native: 'Deutsch',
    instruction:
      'All visible text, headings, badges, and icon labels MUST be written in clear, trustworthy German (Deutsch) suitable for Amazon DE.',
  },
  es: {
    name: 'Spanish',
    native: 'Español',
    instruction:
      'All visible text, headings, badges, and icon labels MUST be written in natural commercial Spanish (Español).',
  },
  fr: {
    name: 'French',
    native: 'Français',
    instruction:
      'All visible text, headings, badges, and icon labels MUST be written in refined commercial French (Français).',
  },
};

/**
 * Auto-detects the product vertical so environments, props, scale references,
 * before/after pain points, and applicable-item icons fit the product natively.
 */
function detectCategoryProfile(project: Project): CategoryProfileId {
  const hay = `${project.name} ${project.category} ${project.sellingPoints.join(' ')}`.toLowerCase();

  // Order matters: more specific storage categories before generic furniture/shelf keywords
  if (
    /(shoe\s*rack|shoe\s*cabinet|shoe\s*organizer|shoe\s*shelf|shoe\s*tower|boot\s*rack|shoe\s*storage|鞋架|鞋柜|鞋盒|换鞋凳)/.test(
      hay
    )
  ) {
    return 'shoe_storage';
  }
  if (
    /(dish\s*rack|dish\s*drying|spice\s*rack|under\s*sink|kitchen\s*organizer|kitchen\s*storage|kitchen\s*rack|pantry\s*organizer|pot\s*rack|pan\s*organizer|utensil\s*holder|cutting\s*board\s*holder|fruit\s*basket|microwave\s*stand|bakers\s*rack|sink\s*caddy|厨房收纳|沥水架|碗碟架|调料架|水槽下|锅架|微波炉架|厨房置物架)/.test(
      hay
    )
  ) {
    return 'kitchen_storage';
  }
  if (
    /(shower\s*caddy|bathroom\s*organizer|bathroom\s*shelf|over\s*the\s*toilet|laundry\s*hamper|clothes\s*rack|garment\s*rack|closet\s*organizer|rolling\s*cart|utility\s*cart|storage\s*cart|vanity\s*organizer|浴室|卫生间|淋浴|衣帽间|挂衣架|晾衣架|收纳车|推车|洗衣篮)/.test(
      hay
    )
  ) {
    return 'home_bath_storage';
  }
  if (
    /(espresso|coffee\s*maker|air\s*fryer|blender|kettle|toaster|vacuum|humidifier|air\s*purifier|lamp|speaker|headphone|charger|power\s*bank|fan|heater|steamer|massager|咖啡机|空气炸锅|破壁机|热水壶|加湿器|净化器|吸尘器|台灯|音响|耳机|充电宝|小家电|数码)/.test(
      hay
    )
  ) {
    return 'small_appliance_tech';
  }
  if (
    /(sideboard|buffet|credenza|tv\s*stand|console\s*table|coffee\s*table|dining\s*table|computer\s*desk|standing\s*desk|dresser|wardrobe|bookcase|bookshelf|nightstand|storage\s*cabinet|sofa|chair|furniture|餐边柜|电视柜|茶几|书桌|斗柜|衣柜|书柜|床头柜|边柜|沙发|家具)/.test(
      hay
    )
  ) {
    return 'large_furniture';
  }
  return 'general_product';
}

export function formatDimensionsText(
  d: DimensionsSpec,
  useWdhLabels = false
): string {
  const parts: string[] = [];
  const lLabel = useWdhLabels ? 'W' : 'L';
  const wLabel = useWdhLabels ? 'D' : 'W';
  const dims = [
    d.length ? `${lLabel}: ${d.length} ${d.unit}` : '',
    d.width ? `${wLabel}: ${d.width} ${d.unit}` : '',
    d.height ? `H: ${d.height} ${d.unit}` : '',
  ].filter(Boolean);
  if (dims.length) parts.push(dims.join(' × '));
  if (d.weight) parts.push(d.weight);
  if (d.extraSpecs) parts.push(d.extraSpecs);
  return parts.join(' | ');
}

function chooseRatio(
  category: ShotCategory,
  index: number,
  ratioMode: PlanRequestConfig['ratioMode']
): AspectRatio {
  if (ratioMode !== 'mixed') return ratioMode;
  if (category === 'scene') {
    const cycle: AspectRatio[] = ['4:3', '3:4', '1:1', '16:9', '3:4', '4:3'];
    return cycle[index % cycle.length];
  }
  if (category === 'selling_point') {
    const cycle: AspectRatio[] = ['1:1', '3:4', '1:1', '4:3', '1:1'];
    return cycle[index % cycle.length];
  }
  if (category === 'dimension') return '1:1';
  if (category === 'detail') return index % 2 === 0 ? '1:1' : '3:4';
  return '16:9';
}

function pickReferenceIdsForCategory(
  category: ShotCategory,
  refs: ReferenceImage[]
): string[] {
  if (!refs.length) return [];
  const cleanAppearance = refs.filter((r) =>
    ['front', 'side', 'back'].includes(r.role)
  );
  if (category === 'scene' || category === 'usage') {
    return (cleanAppearance.length ? cleanAppearance : [refs[0]]).map(
      (r) => r.id
    );
  }
  return refs.map((r) => r.id);
}

function splitSellingPoint(raw: string): { headline: string; subtext: string } {
  const cleaned = raw.trim();
  const dashSplit = cleaned.split(/(?:\s+[—–-]\s+|\s*[—–:|]\s*)/);
  if (dashSplit.length >= 2 && dashSplit[0].trim().length <= 42) {
    return {
      headline: dashSplit[0].trim(),
      subtext: dashSplit.slice(1).join(' · ').trim(),
    };
  }
  const words = cleaned.split(/\s+/);
  if (words.length <= 5) {
    return { headline: cleaned, subtext: '' };
  }
  return {
    headline: words.slice(0, 4).join(' '),
    subtext: cleaned,
  };
}

interface CreativeDirective {
  shortZhLabel: string;
  palette: string;
  cameraAndComposition: string;
  propsAndStory: string;
  graphicTheme?: string;
}

interface SlotSpec {
  category: ShotCategory;
  catIndex: number;
  aspectRatio: AspectRatio;
  directive: CreativeDirective;
  focusSellingPoint?: string;
}

function buildCategoryDirectives(
  profile: CategoryProfileId,
  project: Project,
  highContrast: boolean
): Record<ShotCategory, CreativeDirective[]> {
  const loadText = project.dimensions.weight
    ? project.dimensions.weight
    : 'Heavy-Duty Reliable Capacity';
  const extraSpecText = project.dimensions.extraSpecs || '';
  const dimsText = formatDimensionsText(
    project.dimensions,
    profile === 'large_furniture' || profile === 'shoe_storage'
  );

  // ==================== 1. SHOE RACK / ENTRYWAY STORAGE ====================
  if (profile === 'shoe_storage') {
    return {
      scene: [
        {
          shortZhLabel: '深海蓝/炭灰高级入户玄关（高反差现代门厅）',
          palette: highContrast
            ? 'DEEP SLATE-BLUE / CHARCOAL ENTRYWAY WALL + warm architectural sconce + light terrazzo/stone floor (crisp high-contrast backdrop making the shoe rack POP!)'
            : 'Clean bright modern entryway daylight',
          cameraAndComposition:
            '35-degree side-oblique entryway photograph beside a black-framed front door and wall coat hooks. Rack neatly holds real diverse footwear: crisp white sneakers, leather loafers, suede ankle boots, and women’s heels.',
          propsAndStory: 'Elevated welcoming foyer organization.',
        },
        {
          shortZhLabel: '真实家庭出门换鞋互动抓拍（人物+自然生活感）',
          palette: highContrast
            ? 'COOL NORDIC LIGHT-GRAY MUDROOM + natural oak bench + crisp morning window light'
            : 'Bright natural morning entryway light',
          cameraAndComposition:
            '24mm WIDE-ANGLE CANDID SHOT pulled back (~40% frame scale). A young homeowner in jeans and knit sweater sits on an entryway bench or leans over placing fresh running shoes onto the rack while a dog leash hangs on the wall nearby.',
          propsAndStory: 'Authentic everyday American household entryway moment.',
        },
        {
          shortZhLabel: '45° 极端近景俯拍分层装鞋特写（局部裁切·显容量）',
          palette: 'CRISP HIGH-KEY BRIGHT WHITE + rich leather, suede, and woven sneaker textures',
          cameraAndComposition:
            'EXTREME 45-DEGREE HIGH-ANGLE CLOSE-UP tightly cropped onto 2–3 loaded tiers of the rack (DO NOT show an empty far wall). Clearly showcases true tier spacing holding men’s sneakers, women’s pumps, and tall boots (or removable shelf space).',
          propsAndStory: 'Tactile proof of generous shoe fit & vertical clearance.',
        },
        {
          shortZhLabel: '步入式衣帽间轻奢展示（暗胡桃木与暖灯带氛围）',
          palette: highContrast
            ? 'WARM WALNUT / TAUPE WALK-IN CLOSET WITH SOFT LED SHELF LIGHTING + plush neutral rug'
            : 'Bright walk-in closet daylight',
          cameraAndComposition:
            'Diagonal closet interior view showcasing the rack seamlessly organizing curated boots, dress shoes, handbags, and linen storage bins inside a boutique dressing room.',
          propsAndStory: 'Proves the rack works equally well inside closets & bedrooms.',
        },
        {
          shortZhLabel: '窄过道/门后小空间极致利用场景（公寓极简风）',
          palette: 'CRISP WHITE & SAGE-GREEN APARTMENT HALLWAY + pale birch floor',
          cameraAndComposition:
            'Narrow hallway perspective proving slim footprint and zero obstruction next to an open doorway and potted snake plant.',
          propsAndStory: 'Appeals directly to apartment & small-space buyers.',
        },
      ],
      selling_point: [
        {
          shortZhLabel: 'BEFORE / AFTER 满地乱鞋变整齐强对比图',
          palette:
            '50/50 SPLIT: Left desaturated chaotic entryway floor ("BEFORE: Messy Pile of Shoes" red badge) vs Right crisp bright organized rack ("AFTER: Neat & Accessible" emerald badge)',
          cameraAndComposition:
            'Side-by-side transformation split: Left shows 12+ mismatched sneakers, boots, and slippers scattered chaotically across the doormat; Right shows every single pair neatly aligned on our exact shoe rack with clear open floor space.',
          propsAndStory: 'Highest-converting pain-point visual for shoe storage.',
          graphicTheme: 'Bold red/emerald split tags, crisp white sans-serif.',
        },
        {
          shortZhLabel: '深藏蓝/墨绿杂志风结构拆解图（圆形放大核心工艺）',
          palette: highContrast
            ? 'DEEP MIDNIGHT-NAVY EDITORIAL BACKGROUND + crisp product + 3 circular macro zooms with thin gold/white leader lines'
            : 'Clean architectural studio infographic',
          cameraAndComposition:
            'High-contrast editorial anatomy graphic showing the fully loaded shoe rack with 3 clean circular macro zooms highlighting its real structural selling points (e.g., thickened frame/bars, adjustable/tall-boot clearance, non-slip protective feet — strictly faithful to reference photo!).',
          propsAndStory: 'Premium design feel elevating perceived quality.',
          graphicTheme: 'Crisp white & champagne-gold typography on midnight navy.',
        },
        {
          shortZhLabel: 'OURS vs OTHERS 稳固承重与防锈耐用对比卡',
          palette:
            'CRISP WHITE SPLIT: Left vibrant teal-green "OURS" (✓) vs Right muted charcoal-gray "OTHERS" (✗)',
          cameraAndComposition:
            '50/50 comparison: Left shows our exact sturdy, straight, fully loaded shoe rack standing rock-solid with reinforced frame & smooth rust-resistant finish; Right shows a cheap flimsy plastic/wire competitor rack visibly sagging, leaning, and collapsing under shoe weight.',
          propsAndStory: 'Directly overcomes buyer fear of wobbly shoe racks.',
          graphicTheme: 'Teal-green checkmarks vs red X marks.',
        },
        {
          shortZhLabel: '对角斜切全鞋型兼容展示图（运动鞋/高跟鞋/长靴通吃）',
          palette: 'CRISP LIGHT-GRAY STUDIO + BOLD BLACK & AMBER SWISS TYPOGRAPHY',
          cameraAndComposition:
            'Dynamic diagonal split showing close-up of tall boots & bulky men’s sneakers fitting effortlessly on one side and full-capacity stacked family shoes on the other, highlighting real capacity specs.',
          propsAndStory: 'Answers "will my boots and size-12 sneakers fit?" immediately.',
          graphicTheme: 'Bold black Swiss typography with warm amber accent.',
        },
      ],
      dimension: [
        {
          shortZhLabel: '精准三维尺寸与规格参数白底图纸',
          palette: 'PURE #FFFFFF STUDIO WHITE + sharp black drafting lines',
          cameraAndComposition: `Complete uncropped product centered with >=20% white margins, exact edge-aligned architectural arrows showing ONLY known real dimensions (${dimsText || 'provided dimensions'}) — NEVER draw blank "W: ____" underscores! Clean bottom spec bar (${loadText} ${extraSpecText}).`,
          propsAndStory: 'Crystal-clear dimensional specification.',
          graphicTheme: 'Swiss architectural black/slate drafting lines.',
        },
        {
          shortZhLabel: '真实鞋码与成人身高比例对照图（直观感知大小）',
          palette: 'SOFT COOL ARCHITECTURAL GRAY STUDIO + crisp navy scale lines',
          cameraAndComposition: `REAL-WORLD SCALE COMPARISON: Shows an adult (5'6" / 168cm) standing casually beside the shoe rack in a clean entryway, with real Men's US 11 sneakers and tall boots on the rack so buyers immediately gauge exact height and width (${dimsText || 'exact provided specs'}) — ZERO blank underscores!`,
          propsAndStory: 'Eliminates size guesswork.',
          graphicTheme: 'Clean navy scale lines & dual imperial/metric labels.',
        },
        {
          shortZhLabel: '免工具/3步轻松快装与防滑稳固指南',
          palette: 'CLEAN OFF-WHITE + SAGE-GREEN & CHARCOAL 3-STEP WORKFLOW',
          cameraAndComposition:
            'Clean 3-step visual strip: Step 1 Labeled Parts Ready, Step 2 Quick Snap/Tighten Assembly in Minutes, Step 3 Load Up & Enjoy Stable Storage — zero blank dimension lines!',
          propsAndStory: 'Removes assembly anxiety.',
          graphicTheme: 'Clean rounded step pills & crisp icons.',
        },
      ],
      detail: [
        {
          shortZhLabel: '黑曜炭灰暗调聚光灯·材质结构奢感特写',
          palette: highContrast
            ? 'DEEP MATTE CHARCOAL / OBSIDIAN STUDIO + warm directional rim spotlight'
            : 'Sculpted studio macro lighting',
          cameraAndComposition:
            'Apple/Dyson-style dark-mode 3-panel macro strip zooming strictly into the REAL visible craftsmanship of the uploaded shoe rack (frame tubing/wood finish texture, precision corner joint/connector, non-slip foot pad & raised edge).',
          propsAndStory: 'Makes an everyday shoe rack look premium and rock-solid.',
          graphicTheme: 'Ultra-thin white leader lines on dark charcoal.',
        },
        {
          shortZhLabel: '纯白实验室三联实测（防水易擦 + 承重节点 + 防滑护地板）',
          palette: 'CRISP BRIGHT LABORATORY DAYLIGHT MACRO',
          cameraAndComposition:
            '3 vertical macro photo strips separated by thin white lines: Left = water droplets beading on easy-wipe waterproof/rustproof surface; Center = close-up of reinforced structural joint/bracket; Right = close-up of non-slip floor-protecting foot pad on hardwood.',
          propsAndStory: 'Tactile quality proof.',
          graphicTheme: 'Minimal crisp dark pill labels.',
        },
        {
          shortZhLabel: '2×2 材质纹理与细节工艺微距四宫格',
          palette: 'CLEAN NEUTRAL STUDIO MACRO DAYLIGHT',
          cameraAndComposition:
            '2x2 symmetrical macro close-up collage showing 4 real close-up angles of the rack’s surface coating, bar/shelf support, side frame edge, and bottom foot detail with crisp 2-word labels.',
          propsAndStory: 'Comprehensive close-up quality inspection.',
          graphicTheme: 'Clean corner caption badges.',
        },
      ],
      usage: [
        {
          shortZhLabel: '三风格撞色空间联排 A+（入户玄关 | 衣帽间 | 卧室/阳台）',
          palette: highContrast
            ? 'THREE DISTINCT ROOM PALETTES: Panel 1 Deep Slate-Blue Entryway | Panel 2 Warm Taupe Walk-in Closet | Panel 3 Crisp Light-Gray Bedroom/Mudroom'
            : 'Three distinct bright rooms side-by-side',
          cameraAndComposition:
            '16:9 widescreen 3-panel vertical triptych separated by thin white lines with crisp headings ("ENTRYWAY" | "WALK-IN CLOSET" | "MUDROOM & BEDROOM").',
          propsAndStory: 'Multi-room versatility at a glance.',
          graphicTheme: 'Clean editorial headings.',
        },
        {
          shortZhLabel: '深色品牌宣言 A+ 首图（藏蓝/墨绿画报分屏）',
          palette: highContrast
            ? 'LEFT 38% DEEP FOREST-GREEN OR MIDNIGHT-NAVY PANEL with crisp white luxury typography + RIGHT 62% sunlit architectural entryway'
            : 'Refined editorial split brand banner',
          cameraAndComposition:
            'Asymmetric luxury brand banner: bold 3-4 word tagline + 1 concise sentence + 3 clean white icons with readable labels on the left; styled entryway/closet photo on the right.',
          propsAndStory: 'Flagship brand authority banner.',
          graphicTheme: 'White typography on deep solid editorial block.',
        },
        {
          shortZhLabel: '满载鞋履实景 + 6 大适配鞋型/物品图标矩阵 A+',
          palette: 'CRISP OFF-WHITE + SLATE-TEAL REFINED LINE ICONS',
          cameraAndComposition:
            '16:9 split A+ banner: Left 55% shows the rack fully loaded with diverse footwear & storage bins; Right 45% has clean heading + 2x3 grid of thin minimalist icons WITH crisp readable labels under EVERY icon (Sneakers, Heels, Tall Boots, Slippers, Storage Boxes, Bags).',
          propsAndStory: 'Instant clarity on everyday storage capacity.',
          graphicTheme: 'Thin-stroke slate-teal icons with clear labels.',
        },
      ],
    };
  }

  // ==================== 2. KITCHEN STORAGE / ORGANIZERS ====================
  if (profile === 'kitchen_storage') {
    return {
      scene: [
        {
          shortZhLabel: '深墨绿/炭灰高级现代厨房台面（高反差质感大片）',
          palette: highContrast
            ? 'DEEP MATTE CHARCOAL / FOREST-GREEN SUBWAY TILE BACKSPLASH + honed white marble counter + matte-black kitchen faucet + warm under-cabinet glow'
            : 'Clean modern bright kitchen countertop',
          cameraAndComposition:
            '35-degree diagonal kitchen countertop photograph making the organizer POP dramatically against rich dark tiles. Neatly loaded with real culinary staples (glass olive oil dispenser, ceramic spice jars, chef knife, stoneware plates, fresh rosemary).',
          propsAndStory: 'Designer chef-kitchen aesthetic that stands out in search results.',
        },
        {
          shortZhLabel: '真实下厨拿取互动抓拍（北欧浅灰明亮厨房）',
          palette: highContrast
            ? 'COOL NORDIC LIGHT-GRAY CABINETRY + stainless steel sink/appliances + bright morning window daylight'
            : 'Bright natural kitchen daylight',
          cameraAndComposition:
            'Candid 45-degree lifestyle photograph showing a home cook’s hands smoothly reaching for a spice jar / sliding out a tier / placing a freshly washed plate onto the organizer while prepping fresh vegetables on a wooden cutting board nearby.',
          propsAndStory: 'Real human-scale kitchen workflow proving ergonomic ease.',
        },
        {
          shortZhLabel: '90° 纯垂直俯拍 / 45° 极端近景满载收纳特写',
          palette: 'CRISP HIGH-KEY WHITE MARBLE + colorful spices, amber oil bottles, ceramic bowls & fresh herbs',
          cameraAndComposition:
            'STEEP 45-DEGREE OVERHEAD CLOSE-UP tightly cropped on the loaded organizer (showing smart compartmentalization, clean drainage/sliding access, and generous capacity without dead background space).',
          propsAndStory: 'Satisfying visual organization close-up.',
        },
        {
          shortZhLabel: '橱柜内部 / 水槽下方 / 食品储藏室空间实战场景',
          palette: highContrast
            ? 'CRISP CLEAN WHITE CABINET INTERIOR OR WARM OAK PANTRY SHELVES + bright natural fill light'
            : 'Clean bright pantry/under-sink lighting',
          cameraAndComposition:
            'Realistic eye-level shot showing the organizer tucked cleanly inside a kitchen pantry shelf or under-sink cabinet (avoiding plumbing pipes effortlessly) loaded with tall cleaning bottles, dish pods, sponges, or dry-goods jars.',
          propsAndStory: 'Proves real spatial fit in tight kitchen zones.',
        },
        {
          shortZhLabel: '开放式厨房大景深远景（主体自然融入完整厨房）',
          palette: 'COASTAL SAGE-BLUE ISLAND & WHITE SHAKER KITCHEN + warm sunlight',
          cameraAndComposition:
            '24mm wide establishing kitchen shot pulling back to show full counter, island, and natural window light with the organizer cleanly anchoring the prep zone (~40% frame scale).',
          propsAndStory: 'Full real-home context.',
        },
      ],
      selling_point: [
        {
          shortZhLabel: 'BEFORE / AFTER 杂乱厨房台面/水槽下变整洁强对比',
          palette:
            '50/50 SPLIT: Left desaturated cluttered messy kitchen counter/under-sink ("BEFORE: Messy & Hard to Reach" red tag) vs Right sparkling sunlit organized rack ("AFTER: Neat & Space-Saving" emerald tag)',
          cameraAndComposition:
            'High-impact before-and-after transformation: Left shows tangled cleaning bottles, overflowing spices, and piled-up wet dishes crowding the counter/cabinet; Right shows EVERYTHING neatly tiered on our exact kitchen organizer with double the usable space.',
          propsAndStory: '#1 highest-converting visual for kitchen organizers.',
          graphicTheme: 'Bold red/emerald transformation tags, crisp white sans-serif.',
        },
        {
          shortZhLabel: '午夜海军蓝杂志风功能解剖图（圆形微距 + 精准引线）',
          palette: highContrast
            ? 'DEEP MIDNIGHT-NAVY / DARK TEAL EDITORIAL BACKGROUND + crisp product + 3 circular macro zooms with clean gold/white leader lines'
            : 'Clean studio architectural infographic',
          cameraAndComposition:
            'Editorial feature breakdown showing the loaded kitchen organizer against a rich dark navy/teal backdrop with 3 crisp circular macro zooms pointing directly to its REAL selling points (strictly matching reference photo structure — e.g., rustproof frame, smooth pull-out/drainage, non-slip feet/guardrail).',
          propsAndStory: 'Stands out dramatically from generic white Amazon infographics.',
          graphicTheme: 'Crisp white & gold typography on deep navy.',
        },
        {
          shortZhLabel: 'OURS vs OTHERS 防锈承重实测对比卡（烤漆防锈 vs 竞品生锈摇晃）',
          palette:
            'CRISP PURE WHITE SPLIT: Left vibrant teal-green "OURS" (✓) vs Right muted charcoal-gray "OTHERS" (✗)',
          cameraAndComposition:
            '50/50 durability comparison: Left shows close-up of water beading cleanly off our smooth rustproof coated surface & rock-solid thick frame; Right shows a cheap competitor wire rack visibly rusted, stained, and wobbling unevenly.',
          propsAndStory: 'Eliminates the #1 kitchen rack fear (rust & wobbling).',
          graphicTheme: 'Teal-green checkmarks vs red X marks.',
        },
        {
          shortZhLabel: '对角斜切重载稳固实证图（稳托重锅/油瓶/碗盘）',
          palette: 'CRISP LIGHT-GRAY STUDIO + BOLD BLACK & AMBER SWISS TYPOGRAPHY',
          cameraAndComposition: `Dynamic diagonal slash dividing a close-up of heavy kitchen items (tall glass oil bottles, stacked ceramic plates, cast-iron skillet, or detergent jugs) resting effortlessly on the organizer from a full loaded view, paired with a bold "${loadText}" badge.`,
          propsAndStory: 'Proves real everyday load stability.',
          graphicTheme: 'Bold black typography with crisp amber accent.',
        },
      ],
      dimension: [
        {
          shortZhLabel: '精准三维尺寸与规格参数白底图纸',
          palette: 'PURE #FFFFFF STUDIO WHITE + sharp matte black architectural lines',
          cameraAndComposition: `Complete uncropped product centered with >=20% pure white margins, razor-sharp edge-aligned arrows displaying ONLY known real dimensions (${dimsText || 'provided dimensions'}) — NEVER draw blank "W: ____" underscores! Clean bottom spec bar (${loadText} ${extraSpecText}).`,
          propsAndStory: 'Exact dimensional reference for cabinet/counter fit.',
          graphicTheme: 'Minimalist Swiss drafting lines.',
        },
        {
          shortZhLabel: '厨房实景参照物比例图（对比水龙头/盘子/油瓶大小）',
          palette: 'SOFT COOL ARCHITECTURAL GRAY KITCHEN STUDIO + crisp navy scale lines',
          cameraAndComposition: `REAL KITCHEN SCALE COMPARISON: Places the organizer on a clean counter next to universally recognizable kitchen items (standard 10-inch dinner plate, tall olive oil bottle, or kitchen faucet) with ONLY the real provided exterior dimensions (${dimsText || 'provided specs'}) neatly annotated — ZERO blank underscores!`,
          propsAndStory: 'Instantly lets shoppers visualize counter & cabinet clearance.',
          graphicTheme: 'Clean navy scale callouts with imperial/metric labels.',
        },
        {
          shortZhLabel: '免工具/3步轻松安装与防滑稳固示意图',
          palette: 'CLEAN OFF-WHITE + SAGE-GREEN & CHARCOAL 3-STEP GUIDE',
          cameraAndComposition:
            'Clean 3-step visual strip showing effortless setup: Step 1 Unbox Parts, Step 2 Quick Tool-Free / 3-Minute Assembly, Step 3 Load & Organize Immediately — zero blank dimension lines!',
          propsAndStory: 'Highlights effortless setup right out of the box.',
          graphicTheme: 'Clean step pills and crisp line icons.',
        },
      ],
      detail: [
        {
          shortZhLabel: '黑曜炭灰暗调聚光灯·防锈材质与结构奢感特写',
          palette: highContrast
            ? 'DEEP MATTE CHARCOAL / OBSIDIAN STUDIO + dramatic warm spotlight'
            : 'Sculpted studio macro lighting',
          cameraAndComposition:
            'Apple/Dyson-style dark-mode 3-panel macro strip zooming strictly into the REAL visible craftsmanship of the uploaded organizer (powder-coated rustproof finish, thickened load-bearing frame/rail, anti-slip silicone feet or raised safety guardrail).',
          propsAndStory: 'Premium engineering visual.',
          graphicTheme: 'Ultra-thin white leader lines on obsidian charcoal.',
        },
        {
          shortZhLabel: '纯白实验室三联实测（防水防锈水珠 + 防滑吸盘/脚垫 + 稳固连接）',
          palette: 'CRISP BRIGHT LABORATORY DAYLIGHT MACRO',
          cameraAndComposition:
            '3 vertical macro strips separated by thin white lines: Left = crystal water droplets beading cleanly on waterproof rust-resistant finish; Center = close-up of smooth sliding rail / sturdy joint / guardrail; Right = close-up of non-slip silicone foot pad gripping marble counter.',
          propsAndStory: 'Tactile proof of kitchen durability.',
          graphicTheme: 'Clean dark pill labels.',
        },
        {
          shortZhLabel: '2×2 材质纹理与功能细节微距四宫格',
          palette: 'CLEAN NEUTRAL STUDIO MACRO DAYLIGHT',
          cameraAndComposition:
            '2x2 symmetrical macro collage highlighting 4 authentic physical details of the product (surface finish, corner edge, support bracket/tray, base grip) with crisp 2-word captions.',
          propsAndStory: 'Detailed craftsmanship inspection.',
          graphicTheme: 'Minimal corner caption tags.',
        },
      ],
      usage: [
        {
          shortZhLabel: '三空间撞色应用联排 A+（厨房台面 | 水槽下方 | 卫浴/储藏室）',
          palette: highContrast
            ? 'THREE DISTINCT ROOM PALETTES: Panel 1 Deep Charcoal Kitchen Counter | Panel 2 Crisp White Under-Sink / Pantry | Panel 3 Soft Slate-Blue Bathroom Vanity'
            : 'Three distinct bright spaces side-by-side',
          cameraAndComposition:
            '16:9 widescreen 3-panel vertical triptych separated by thin white lines with crisp headings ("KITCHEN COUNTER" | "UNDER SINK & PANTRY" | "BATHROOM VANITY").',
          propsAndStory: 'Proves versatile multi-room utility.',
          graphicTheme: 'Clean editorial titles.',
        },
        {
          shortZhLabel: '深色高级感品牌宣言 A+ 首图（墨绿/藏蓝画报分屏）',
          palette: highContrast
            ? 'LEFT 38% DEEP FOREST-GREEN OR MIDNIGHT-NAVY PANEL with crisp white editorial typography + RIGHT 62% sunlit architectural kitchen'
            : 'Refined editorial split brand banner',
          cameraAndComposition:
            'Asymmetric luxury brand banner: bold 3-4 word tagline + 1 concise sentence + 3 clean white icons with readable labels on the left; styled modern kitchen photo on the right.',
          propsAndStory: 'Flagship A+ header banner.',
          graphicTheme: 'Luxury white typography on deep solid color block.',
        },
        {
          shortZhLabel: '满载收纳实景 + 6 大适配厨房物品图标矩阵 A+',
          palette: 'CRISP OFF-WHITE + SLATE-TEAL REFINED LINE ICONS',
          cameraAndComposition:
            '16:9 split A+ banner: Left 55% shows the organizer neatly loaded with real kitchen items; Right 45% has bold clean heading + 2x3 grid of thin minimalist icons WITH crisp readable labels under EVERY icon (Spice Jars, Oils & Sauces, Plates & Bowls, Utensils, Cleaning Bottles, Pantry Goods).',
          propsAndStory: 'Instant visual inventory of what fits.',
          graphicTheme: 'Thin-stroke slate-teal icons with clear text labels.',
        },
      ],
    };
  }

  // ==================== 3. BATHROOM / CLOSET / LAUNDRY STORAGE ====================
  if (profile === 'home_bath_storage') {
    return {
      scene: [
        {
          shortZhLabel: '深石板灰轻奢水疗浴室/衣帽间（高反差暗调撞色）',
          palette: highContrast
            ? 'DEEP SLATE-GRAY NATURAL STONE TILE + warm spa sconce lighting + plush rolled white towels & amber glass shampoo bottles'
            : 'Bright spa-clean bathroom/closet daylight',
          cameraAndComposition:
            '35-degree diagonal luxury spa bathroom or boutique closet shot making the organizer pop dramatically against deep architectural tile, loaded with amber pump bottles, rolled towels, and minimalist essentials.',
          propsAndStory: 'Five-star hotel spa / boutique dressing-room aesthetic.',
        },
        {
          shortZhLabel: '真实日常拿取互动抓拍（清爽北欧自然光）',
          palette: 'COOL NORDIC WHITE & PALE SAGE BATHROOM/LAUNDRY + crisp daylight',
          cameraAndComposition:
            'Candid lifestyle photograph showing a person’s hand naturally reaching for a rolled towel, skincare bottle, or folded garment from the organizer in a sunlit lived-in home.',
          propsAndStory: 'Authentic everyday usability and human scale.',
        },
        {
          shortZhLabel: '45° 极端近景俯拍满载细节（局部裁切·显收纳力）',
          palette: 'CRISP HIGH-KEY BRIGHT WHITE + tactile folded fabrics, skincare jars & botanical accents',
          cameraAndComposition:
            'Steep 45-degree close-up tightly cropped onto the loaded tiers/baskets proving generous capacity and tidy organization.',
          propsAndStory: 'Immediate visual proof of capacity.',
        },
        {
          shortZhLabel: '多场景阳台洗衣房/卧室角落实景（海盐蓝撞色）',
          palette: highContrast
            ? 'SOFT COASTAL SLATE-BLUE WALL + woven baskets + sunlit laundry/bedroom corner'
            : 'Bright sunlit laundry/bedroom corner',
          cameraAndComposition:
            'Wide room perspective showing the organizer effortlessly fitting beside a washer/dryer, vanity, or bedroom corner (~40% frame scale).',
          propsAndStory: 'Shows effortless fit across small home spaces.',
        },
      ],
      selling_point: [
        {
          shortZhLabel: 'BEFORE / AFTER 杂乱卫浴/衣物变清爽强对比',
          palette:
            '50/50 SPLIT: Left desaturated cluttered countertop/floor ("BEFORE: Cluttered & Cramped" red tag) vs Right crisp spa-clean organized product ("AFTER: Neat & Spa-Like" emerald tag)',
          cameraAndComposition:
            'Side-by-side transformation showing scattered toiletries/towels/clothes on the left transformed into tidy vertical organization on our exact product on the right.',
          propsAndStory: 'Instant emotional before-and-after conversion punch.',
          graphicTheme: 'Red/emerald split tags, crisp white sans-serif.',
        },
        {
          shortZhLabel: '深藏蓝杂志风结构拆解海报（圆形微距 + 引线）',
          palette: highContrast
            ? 'DEEP MIDNIGHT-NAVY EDITORIAL BACKGROUND + crisp product + 3 circular macro zooms with gold/white leader lines'
            : 'Clean studio architectural infographic',
          cameraAndComposition:
            'Editorial breakdown pointing to the product’s real structural features (waterproof/rustproof finish, ventilated drainage/breathable shelf, sturdy base/wheels/hooks — strictly faithful to reference photo!).',
          propsAndStory: 'Elevated luxury brand presentation.',
          graphicTheme: 'White & gold typography on deep navy.',
        },
        {
          shortZhLabel: 'OURS vs OTHERS 防水防锈耐用对比卡',
          palette:
            'CRISP PURE WHITE SPLIT: Left teal-green "OURS" (✓) vs Right muted gray "OTHERS" (✗)',
          cameraAndComposition:
            '50/50 comparison showing waterproof rustproof durability and rock-solid stability on the left vs rusted, sagging, or mildewed competitor on the right.',
          propsAndStory: 'Eliminates humidity/rust concerns.',
          graphicTheme: 'Teal checkmarks vs red X marks.',
        },
        {
          shortZhLabel: '对角斜切承重稳固实证图',
          palette: 'CRISP LIGHT-GRAY STUDIO + BOLD BLACK & AMBER SWISS TYPOGRAPHY',
          cameraAndComposition: `Diagonal split showing heavy full-size bottles/detergent jugs/folded linens loaded cleanly with a bold "${loadText}" badge.`,
          propsAndStory: 'Proves everyday heavy-load stability.',
          graphicTheme: 'Bold Swiss black typography.',
        },
      ],
      dimension: [
        {
          shortZhLabel: '精准三维尺寸与规格白底图纸',
          palette: 'PURE #FFFFFF STUDIO WHITE + sharp black architectural lines',
          cameraAndComposition: `Complete uncropped product centered with >=20% white margins, exact edge-aligned arrows showing ONLY known real dimensions (${dimsText || 'provided dimensions'}) — ZERO blank underscores! Clean bottom spec bar (${loadText} ${extraSpecText}).`,
          propsAndStory: 'Clear dimensional spec.',
          graphicTheme: 'Minimalist Swiss drafting lines.',
        },
        {
          shortZhLabel: '真实卫浴/家居参照物比例图',
          palette: 'SOFT COOL ARCHITECTURAL GRAY STUDIO + navy scale lines',
          cameraAndComposition: `Places the organizer beside universally known household anchors (standard pump shampoo bottles, folded bath towels, or adult standing height) with ONLY exact known dimensions (${dimsText || 'provided specs'}) cleanly annotated — ZERO blank underscores!`,
          propsAndStory: 'Intuitive size perception.',
          graphicTheme: 'Clean navy scale callouts.',
        },
        {
          shortZhLabel: '3步轻松快装与稳固安装指南',
          palette: 'CLEAN OFF-WHITE + SAGE-GREEN & CHARCOAL 3-STEP WORKFLOW',
          cameraAndComposition:
            'Clean 3-step installation visual: Step 1 Labeled Parts, Step 2 Quick Assembly, Step 3 Stable Everyday Use.',
          propsAndStory: 'Removes assembly hesitation.',
          graphicTheme: 'Clean step cards & icons.',
        },
      ],
      detail: [
        {
          shortZhLabel: '黑曜炭灰暗调聚光灯·防水工艺与五金特写',
          palette: highContrast
            ? 'DEEP MATTE CHARCOAL / OBSIDIAN STUDIO + dramatic warm spotlight'
            : 'Sculpted studio macro lighting',
          cameraAndComposition:
            'Dark-mode 3-panel macro strip highlighting the real material finish, reinforced joints, and waterproof/anti-slip hardware visible in the reference photo.',
          propsAndStory: 'High-end craftsmanship visual.',
          graphicTheme: 'Ultra-thin white leader lines on obsidian.',
        },
        {
          shortZhLabel: '纯白实验室三联实测（疏水防锈 + 稳固结构 + 防滑细节）',
          palette: 'CRISP BRIGHT LABORATORY DAYLIGHT MACRO',
          cameraAndComposition:
            '3 vertical macro strips: water droplets beading on waterproof surface, close-up of solid frame/bracket joinery, and non-slip foot/wheel/hook detail.',
          propsAndStory: 'Tactile proof of quality.',
          graphicTheme: 'Minimal crisp dark pills.',
        },
      ],
      usage: [
        {
          shortZhLabel: '三风格撞色空间联排 A+（浴室 | 洗衣房 | 卧室/衣帽间）',
          palette: highContrast
            ? 'Panel 1 Deep Slate Spa Bathroom | Panel 2 Crisp White Laundry Room | Panel 3 Soft Coastal-Blue Bedroom/Closet'
            : 'Three bright distinct rooms side-by-side',
          cameraAndComposition:
            '16:9 widescreen 3-panel vertical triptych separated by thin white lines with crisp headings ("BATHROOM" | "LAUNDRY ROOM" | "CLOSET & BEDROOM").',
          propsAndStory: 'Multi-room versatility.',
          graphicTheme: 'Clean editorial titles.',
        },
        {
          shortZhLabel: '深色高级感品牌宣言 A+ 首图',
          palette: highContrast
            ? 'LEFT 38% DEEP FOREST-GREEN OR MIDNIGHT-NAVY PANEL with white typography + RIGHT 62% sunlit spa/home interior'
            : 'Refined editorial split brand banner',
          cameraAndComposition:
            'Asymmetric luxury brand banner with bold 3-4 word headline + 1 short line + 3 labeled white icons on left, styled interior photo on right.',
          propsAndStory: 'Flagship brand banner.',
          graphicTheme: 'White typography on deep solid color block.',
        },
        {
          shortZhLabel: '满载实景 + 6 大适配物品图标矩阵 A+',
          palette: 'CRISP OFF-WHITE + SLATE-TEAL REFINED LINE ICONS',
          cameraAndComposition:
            '16:9 split A+ banner: Left 55% loaded lifestyle photo; Right 45% heading + 2x3 grid of thin minimalist icons WITH crisp readable labels under EVERY icon (Towels, Toiletries, Skincare, Detergents, Linens, Accessories).',
          propsAndStory: 'Clear storage versatility.',
          graphicTheme: 'Thin-stroke slate-teal icons with readable text.',
        },
      ],
    };
  }

  // ==================== 4. LARGE FURNITURE (Sideboards, Tables, Desks, Cabinets) ====================
  if (profile === 'large_furniture') {
    return {
      scene: [
        {
          shortZhLabel: '深墨翡翠墙面轻奢氛围场景（高反差暗调撞色）',
          palette: highContrast
            ? 'DEEP FOREST-EMERALD / DARK SAGE WAINSCOTING WALL + warm brass sconces + dark walnut floor (dramatic high-contrast backdrop making the furniture POP!)'
            : 'Refined warm editorial interior lighting',
          cameraAndComposition:
            '35-degree right-side oblique perspective, evening warm ambient glow, crystal glassware, sculptural art, candlelight in foreground — ZERO repetitive cream coffee-machine setup.',
          propsAndStory: 'Upscale designer dining/living room editorial shot.',
        },
        {
          shortZhLabel: '冷灰北欧墙面·真实家庭与宠物日常客厅（广角大景深抓拍）',
          palette: highContrast
            ? 'COOL NORDIC LIGHT-GRAY PLASTER WALL + navy textile accents + pale ash floor + natural overcast daylight'
            : 'Bright airy living room daylight',
          cameraAndComposition:
            '24mm WIDE-ANGLE FULL-ROOM CANDID SHOT pulled far back (~38% frame scale). A golden retriever naps peacefully on a patterned rug in the foreground while a homeowner naturally interacts with the furniture; authentic lived-in American home.',
          propsAndStory: 'Kills the sterile showroom AI vibe with genuine human/pet warmth.',
        },
        {
          shortZhLabel: '纯 90° 垂直俯拍台面早午餐与办公角（平面构图）',
          palette: highContrast
            ? 'CRISP MODERN MONOCHROME & BOTANICAL GREEN (matte black pour-over kettle, fresh fruit/croissants, linen napkin, laptop corner)'
            : 'Clean modern overhead editorial daylight',
          cameraAndComposition:
            'STRICT 90-DEGREE TOP-DOWN FLAT-LAY PHOTOGRAPH looking straight down onto the surface (and partially opened storage if present on the reference photo). Completely breaks vertical wall photography!',
          propsAndStory: 'Editorial flat-lay showcasing surface depth & lifestyle versatility.',
        },
        {
          shortZhLabel: '清新海盐灰蓝玄关/书房空间（黑拱镜+赤陶撞色）',
          palette: highContrast
            ? 'SOFT COASTAL DUSTY-BLUE / SLATE-BLUE WALL + terracotta & matte black accents + terrazzo/stone floor'
            : 'Bright welcoming coastal daylight',
          cameraAndComposition:
            'Left-to-right diagonal hallway/study view beneath a bold black-framed arched mirror, matte-black lamp, woven catch-all tray, and terracotta bench nearby.',
          propsAndStory: 'Proves effortless multi-room styling beyond one room.',
        },
        {
          shortZhLabel: '45° 极端近景俯拍收纳/功能局部特写（局部裁切）',
          palette: 'CRISP HIGH-KEY BRIGHT WHITE + natural bamboo organizers, stainless cutlery, ceramics',
          cameraAndComposition:
            'EXTREME 45-DEGREE CLOSE-UP tightly cropped on the active storage/functional zone of the furniture (matching exact real compartments from the reference photo — DO NOT show full distant wall).',
          propsAndStory: 'Tactile proof of generous practical interior capacity.',
        },
      ],
      selling_point: [
        {
          shortZhLabel: 'BEFORE / AFTER 杂乱空间变整洁强冲击对比图',
          palette:
            '50/50 SPLIT: Left cool desaturated chaotic room ("BEFORE: Cluttered & Disorganized" red tag) vs Right bright sunlit organized furniture ("AFTER: Neat & Effortless" emerald tag)',
          cameraAndComposition:
            'Side-by-side real-life transformation: Left shows a messy cramped room overflowing with household clutter; Right shows everything neatly organized on & inside our exact furniture piece.',
          propsAndStory: 'Instant emotional transformation payoff.',
          graphicTheme: 'Bold red/emerald split tags, crisp white sans-serif.',
        },
        {
          shortZhLabel: '午夜海军蓝杂志风结构拆解海报（圆形微距+引线）',
          palette: highContrast
            ? 'DEEP MIDNIGHT-NAVY / FOREST-GREEN EDITORIAL BACKGROUND + crisp product + 3 circular macro zooms with thin gold/white leader lines'
            : 'Clean architectural studio infographic',
          cameraAndComposition:
            'High-fashion magazine infographic against a deep navy/emerald backdrop showing the furniture in active/open state (STRICTLY obeying exact real door/drawer count and horizontal row layout from reference photo!) with 3 circular macro zooms and crisp bottom spec strip.',
          propsAndStory: 'Luxury editorial graphic completely distinct from white/orange cards.',
          graphicTheme: 'Champagne-gold & white typography on midnight navy.',
        },
        {
          shortZhLabel: 'OURS vs OTHERS 材质易清洁与耐用实测对比卡',
          palette:
            'CRISP PURE WHITE SPLIT: Left vibrant teal-green "OURS" (✓) vs Right muted charcoal-gray "OTHERS" (✗)',
          cameraAndComposition:
            '50/50 quality proof: Left shows close-up hand effortlessly wiping water droplets off our smooth durable surface; Right shows an inferior bare-board competitor swollen, stained, and peeling.',
          propsAndStory: 'Eliminates fear of cheap furniture quality.',
          graphicTheme: 'Teal-green checkmarks vs crimson X marks.',
        },
        {
          shortZhLabel: '对角斜切双视角高承重卖点图',
          palette: 'CRISP LIGHT-GRAY STUDIO + BOLD BLACK & AMBER SWISS TYPOGRAPHY',
          cameraAndComposition: `Dynamic diagonal slash dividing an elevated 30° close-up of everyday appliances/decor resting effortlessly on top from a straight-on full/open view below, anchored by a clean "${loadText}" badge.`,
          propsAndStory: 'Proves real structural strength.',
          graphicTheme: 'Modern Swiss bold black typography with amber accent.',
        },
        {
          shortZhLabel: '4 宫格多元空间卖点矩阵（四色系一物多用）',
          palette: '4 DISTINCT ROOM PALETTES (Emerald / Coastal Blue / Cool Gray / Crisp White)',
          cameraAndComposition:
            'Clean 2x2 photographic grid showing the exact same furniture styled in 4 different room palettes with sleek minimal dark pills.',
          propsAndStory: 'Maximizes perceived multi-room versatility.',
          graphicTheme: 'Translucent dark pills with crisp white text.',
        },
      ],
      dimension: [
        {
          shortZhLabel: '精准外径尺寸 + 规格参数白底图纸',
          palette: 'PURE #FFFFFF STUDIO WHITE + sharp matte black architectural lines',
          cameraAndComposition: `Complete uncropped furniture centered with >=20% pure white margins, exact edge-aligned measurement arrows showing ONLY known real dimensions (${dimsText || 'provided dimensions'}) — NEVER draw blank "W: ____" underscores! Clean bottom specification table (${loadText} ${extraSpecText}).`,
          propsAndStory: 'Precision technical reference.',
          graphicTheme: 'Swiss architectural black/slate drafting lines.',
        },
        {
          shortZhLabel: '真人身高与家居比例实景对照图（直观感知大小）',
          palette: 'SOFT COOL ARCHITECTURAL GRAY STUDIO + crisp navy scale lines',
          cameraAndComposition: `HUMAN & ROOM SCALE COMPARISON: Realistic adult (5'6" / 168cm) standing naturally beside the furniture in a clean room so buyers immediately feel exact height and span (${dimsText || 'exact provided dimensions'}) — ONLY annotate known exact numbers, ZERO blank underscores!`,
          propsAndStory: 'Eliminates size guesswork.',
          graphicTheme: 'Clean slate-navy scale silhouette & imperial/metric callout.',
        },
        {
          shortZhLabel: '3步稳固安装与安全使用指南',
          palette: 'CLEAN OFF-WHITE + SAGE-GREEN & CHARCOAL 3-STEP WORKFLOW',
          cameraAndComposition:
            'Clean 3-step visual reassurance strip: Step 1 Labeled Parts & Clear Manual, Step 2 Easy Assembly Together, Step 3 Secure Stability / Anti-Tip Setup — zero blank dimension lines!',
          propsAndStory: 'Overcomes assembly anxiety.',
          graphicTheme: 'Clean modern step cards.',
        },
      ],
      detail: [
        {
          shortZhLabel: '黑曜炭灰暗调聚光灯·五金与工艺奢感特写',
          palette: highContrast
            ? 'DEEP MATTE CHARCOAL / OBSIDIAN STUDIO + warm dramatic rim spotlight'
            : 'Sculpted studio close-up lighting',
          cameraAndComposition:
            'Apple/RH-style dark-mode 3-panel macro strip zooming strictly into the REAL visible craftsmanship of the uploaded furniture (exact handle finish, exact panel bevel & hinge style visible on reference photo, solid thick top edge).',
          propsAndStory: 'Luxury flagship hardware presentation.',
          graphicTheme: 'Ultra-thin white leader lines on obsidian charcoal.',
        },
        {
          shortZhLabel: '纯白实验室三联实测（安全稳固 + 五金细节 + 疏水表面）',
          palette: 'CRISP BRIGHT LABORATORY DAYLIGHT MACRO',
          cameraAndComposition:
            '3 vertical edge-to-edge macro strips separated by thin white lines: Left = safety/stability hardware; Center = precision door/joint/catch hardware matching reference photo; Right = glossy water droplets beading cleanly on easy-wipe surface.',
          propsAndStory: 'Tactile proof of durability and safety.',
          graphicTheme: 'Crisp dark pill captions.',
        },
        {
          shortZhLabel: '2×2 材质纹理与细节工艺微距四宫格',
          palette: 'CLEAN NEUTRAL STUDIO MACRO DAYLIGHT',
          cameraAndComposition:
            '2x2 symmetrical macro collage highlighting 4 authentic physical details (surface finish corner, hardware pull, interior build, sturdy shelf/joint) with crisp 2-word captions.',
          propsAndStory: 'Comprehensive close-up quality inspection.',
          graphicTheme: 'Clean corner caption badges.',
        },
      ],
      usage: [
        {
          shortZhLabel: '三风格撞色空间联排 A+（墨绿酒廊 | 海盐蓝玄关 | 现代灰客厅）',
          palette: highContrast
            ? 'THREE DISTINCT ROOM PALETTES: Panel 1 Deep Emerald Dining/Bar | Panel 2 Coastal Slate-Blue Entryway | Panel 3 Crisp Concrete-Gray Living Room'
            : 'Three bright distinct rooms side-by-side',
          cameraAndComposition:
            '16:9 widescreen 3-panel vertical triptych separated by thin white dividers with bold clean room titles.',
          propsAndStory: 'High-impact multi-room A+ showcase.',
          graphicTheme: 'Clean editorial room titles.',
        },
        {
          shortZhLabel: '深色高级感品牌宣言 A+ 首图（午夜藏蓝/墨绿画报）',
          palette: highContrast
            ? 'LEFT 38% DEEP FOREST-GREEN OR MIDNIGHT-NAVY PANEL with crisp cream/white luxury typography + RIGHT 62% sunlit architectural room'
            : 'Refined editorial split brand banner',
          cameraAndComposition:
            'Asymmetric luxury brand banner: bold 3-4 word tagline + 1 concise sentence + 3 clean white icons with readable labels on left; architectural room photo on right.',
          propsAndStory: 'Flagship brand header.',
          graphicTheme: 'Luxury white typography on deep solid color block.',
        },
        {
          shortZhLabel: '全开实景 + 6 大适配物品带字图标矩阵 A+',
          palette: 'CRISP MODERN OFF-WHITE + SLATE-TEAL REFINED LINE ICONS',
          cameraAndComposition:
            '16:9 split A+ banner: Left 55% shows the furniture in exact real open structure (NEVER invent extra shelves/doors beyond the reference photo!) neatly loaded; Right 45% has clean heading + 2x3 grid of thin minimalist icons WITH crisp readable labels under EVERY icon.',
          propsAndStory: 'Clear functional utility overview.',
          graphicTheme: 'Thin-stroke slate-teal icons with clear text labels.',
        },
      ],
    };
  }

  // ==================== 5. SMALL APPLIANCES / CONSUMER TECH ====================
  if (profile === 'small_appliance_tech') {
    return {
      scene: [
        {
          shortZhLabel: '深炭灰/墨绿高端工业影棚大片（暗调聚光灯）',
          palette: highContrast
            ? 'DEEP SLATE-CHARCOAL / DARK MARBLE COUNTER + warm sculpted rim light + atmospheric steam/glow'
            : 'Clean modern editorial lighting',
          cameraAndComposition:
            'Hero 3/4 commercial photography with dramatic contrast, sleek reflections, and rich tactile depth — zero clutter.',
          propsAndStory: 'Flagship industrial-design launch visual.',
        },
        {
          shortZhLabel: '真实手部操作互动抓拍（清爽北欧晨光场景）',
          palette: 'COOL NORDIC BRIGHT DAYLIGHT + natural oak, linen, and fresh morning atmosphere',
          cameraAndComposition:
            'Candid 45-degree action shot showing real human hands effortlessly operating the product (pressing a button, pouring, lifting, or using it in real daily rhythm) with shallow depth of field.',
          propsAndStory: 'Authentic everyday usability and realistic hand scale.',
        },
        {
          shortZhLabel: '90° 纯垂直俯拍桌面美学（Flat-Lay 构图）',
          palette: 'CRISP MINIMALIST STONE + bold contrasting everyday companion items & botanical green',
          cameraAndComposition:
            'Strict 90-degree top-down flat-lay showcasing compact footprint alongside curated daily accessories.',
          propsAndStory: 'Magazine-grade tabletop lifestyle.',
        },
        {
          shortZhLabel: '多场景外出/办公/居家广角实景（展现便携与融入感）',
          palette: 'WARM GOLDEN-HOUR ARCHITECTURAL INTERIOR OR OUTDOOR ADVENTURE',
          cameraAndComposition:
            'Wide environmental shot placing the product naturally inside a real desk, kitchen island, or travel/outdoor setting (~35-45% frame scale).',
          propsAndStory: 'Shows effortless fit in real life.',
        },
      ],
      selling_point: [
        {
          shortZhLabel: 'BEFORE / AFTER 使用痛点对比图（低效繁琐 vs 轻松高效）',
          palette: '50/50 SPLIT: Left desaturated frustrating old routine ("BEFORE") vs Right bright effortless results ("AFTER")',
          cameraAndComposition:
            'Visual transformation comparing the hassle of traditional bulky/slow alternatives on the left against fast, crisp, effortless results with our exact product on the right.',
          propsAndStory: 'High-converting benefit clarity.',
          graphicTheme: 'Bold red/emerald tags, clean modern typography.',
        },
        {
          shortZhLabel: '午夜深蓝科技风功能解剖图（圆形微距 + 引线）',
          palette: highContrast
            ? 'DEEP MIDNIGHT-NAVY / TECH SLATE BACKGROUND + crisp product + 3 circular macro zooms with clean cyan/gold leader lines'
            : 'Clean modern tech studio infographic',
          cameraAndComposition:
            'High-contrast product anatomy highlighting core technical features, controls, ports, and materials strictly faithful to the uploaded reference photo.',
          propsAndStory: 'Premium consumer-tech presentation.',
          graphicTheme: 'Crisp white & accent typography on deep slate.',
        },
        {
          shortZhLabel: 'OURS vs OTHERS 性能与做工实测对比卡',
          palette: 'CRISP PURE WHITE SPLIT: Left teal-green "OURS" (✓) vs Right muted gray "OTHERS" (✗)',
          cameraAndComposition:
            '50/50 comparison contrasting our superior performance, build quality, and convenience against a bulky, noisy, or underpowered generic competitor.',
          propsAndStory: 'Clear competitive differentiation.',
          graphicTheme: 'Teal checkmarks vs red X marks.',
        },
        {
          shortZhLabel: '对角斜切核心性能视觉冲击图',
          palette: 'CRISP STUDIO GRAY + BOLD BLACK & AMBER SWISS TYPOGRAPHY',
          cameraAndComposition:
            'Dynamic diagonal split combining an action close-up of the product delivering its #1 selling point with a crisp key-spec callout badge.',
          propsAndStory: 'Punchy performance showcase.',
          graphicTheme: 'Bold Swiss typography.',
        },
      ],
      dimension: [
        {
          shortZhLabel: '精准尺寸与核心规格白底参数图',
          palette: 'PURE #FFFFFF STUDIO WHITE + crisp black drafting lines',
          cameraAndComposition: `Complete uncropped product centered with >=20% white margins, exact edge-aligned measurement arrows showing ONLY real provided dimensions (${dimsText || 'provided dimensions'}) — ZERO blank underscores! Clean bottom spec table (${loadText} ${extraSpecText}).`,
          propsAndStory: 'Exact dimensional & spec reference.',
          graphicTheme: 'Minimalist Swiss drafting style.',
        },
        {
          shortZhLabel: '日常参照物比例图（手掌/水杯/桌面直观对比大小）',
          palette: 'SOFT COOL ARCHITECTURAL GRAY STUDIO + crisp navy scale lines',
          cameraAndComposition: `Shows the product beside a universally familiar scale anchor (human hand, standard coffee mug, or smartphone) with ONLY known real dimensions (${dimsText || 'provided specs'}) neatly annotated — ZERO blank underscores!`,
          propsAndStory: 'Instant size intuition.',
          graphicTheme: 'Clean navy scale lines.',
        },
      ],
      detail: [
        {
          shortZhLabel: '黑曜炭灰暗调聚光灯·工业设计微距特写',
          palette: highContrast
            ? 'DEEP MATTE CHARCOAL / OBSIDIAN STUDIO + dramatic warm/cool rim spotlight'
            : 'Sculpted studio macro lighting',
          cameraAndComposition:
            'Apple-style dark-mode 3-panel macro strip zooming strictly into the real visible materials, precision controls/buttons, ports, and finish quality of the uploaded product.',
          propsAndStory: 'Flagship hardware craftsmanship.',
          graphicTheme: 'Ultra-thin white leader lines on obsidian.',
        },
        {
          shortZhLabel: '2×2 材质纹理与功能细节微距四宫格',
          palette: 'CLEAN NEUTRAL STUDIO MACRO DAYLIGHT',
          cameraAndComposition:
            '2x2 symmetrical macro collage highlighting 4 authentic functional details of the product with crisp 2-word captions.',
          propsAndStory: 'Close-up quality inspection.',
          graphicTheme: 'Minimal crisp corner tags.',
        },
      ],
      usage: [
        {
          shortZhLabel: '三场景撞色联排 A+（居家 | 办公 | 户外/差旅）',
          palette: highContrast
            ? 'Panel 1 Warm Modern Home | Panel 2 Cool Minimalist Office | Panel 3 Sunlit Outdoor / Travel'
            : 'Three bright distinct environments side-by-side',
          cameraAndComposition:
            '16:9 widescreen 3-panel vertical triptych separated by thin white lines showcasing three distinct real-world usage settings.',
          propsAndStory: 'Versatile everyday companion.',
          graphicTheme: 'Clean editorial titles.',
        },
        {
          shortZhLabel: '深色品牌宣言 A+ 首图',
          palette: highContrast
            ? 'LEFT 38% DEEP NAVY OR OBSIDIAN PANEL with crisp white typography + RIGHT 62% lifestyle action hero photo'
            : 'Refined editorial split brand banner',
          cameraAndComposition:
            'Asymmetric luxury brand banner with bold 3-4 word tagline + 1 concise sentence + 3 clean labeled white icons on left, dramatic lifestyle photo on right.',
          propsAndStory: 'Flagship brand banner.',
          graphicTheme: 'White typography on deep solid color block.',
        },
        {
          shortZhLabel: '使用实景 + 6 大核心亮点图标矩阵 A+',
          palette: 'CRISP OFF-WHITE + SLATE-TEAL REFINED LINE ICONS',
          cameraAndComposition:
            '16:9 split A+ banner: Left 55% lifestyle photo in use; Right 45% clean heading + 2x3 grid of thin minimalist icons WITH crisp readable labels under EVERY icon tailored to the product’s real features.',
          propsAndStory: 'Scannable feature summary.',
          graphicTheme: 'Thin-stroke slate-teal icons with clear text.',
        },
      ],
    };
  }

  // ==================== 6. UNIVERSAL GENERAL PRODUCT (Auto-adapts to ANY SKU!) ====================
  return {
    scene: [
      {
        shortZhLabel: '深色高反差影棚/空间主氛围大片',
        palette: highContrast
          ? 'DEEP ARCHITECTURAL EMERALD / CHARCOAL / SLATE BACKDROP + sculpted warm directional light (dramatic contrast making the product POP!)'
          : 'Clean modern editorial daylight',
        cameraAndComposition:
          '35-degree dynamic oblique perspective inside the product’s most aspirational real-world environment with authentic complementary props.',
        propsAndStory: 'High-contrast flagship hero lifestyle photograph.',
      },
      {
        shortZhLabel: '真实人物日常使用互动抓拍（自然生活感）',
        palette: 'COOL NORDIC NATURAL DAYLIGHT + authentic everyday textures',
        cameraAndComposition:
          'Candid wide/medium lifestyle shot showing a real person naturally interacting with or using this exact product in everyday life, authentic scale and shallow depth of field.',
        propsAndStory: 'Human-centered lifestyle storytelling.',
      },
      {
        shortZhLabel: '90° 纯垂直俯拍 / 45° 极端近景功能特写',
        palette: 'CRISP HIGH-KEY BRIGHT SURFACE + curated companion items',
        cameraAndComposition:
          'Extreme overhead or 45-degree tight close-up focusing on the product in active use — completely breaking straight-on eye-level monotony.',
        propsAndStory: 'Editorial flat-lay / close-up angle.',
      },
      {
        shortZhLabel: '撞色第二使用空间广角实景（拓展使用场景）',
        palette: highContrast
          ? 'SOFT COASTAL SLATE-BLUE OR MODERN CONCRETE-GRAY ENVIRONMENT'
          : 'Bright airy secondary room/environment',
        cameraAndComposition:
          '24mm wide establishing shot placing the product naturally (~40% scale) in a second distinct real-world environment.',
        propsAndStory: 'Demonstrates multi-scenario adaptability.',
      },
    ],
    selling_point: [
      {
        shortZhLabel: 'BEFORE / AFTER 使用前后强冲击对比图',
        palette: '50/50 SPLIT: Left desaturated problem state ("BEFORE" red tag) vs Right bright solved state ("AFTER" emerald tag)',
        cameraAndComposition:
          'Side-by-side transformation visually proving the exact problem this product solves in real life.',
        propsAndStory: 'Instant visual conversion payoff.',
        graphicTheme: 'Bold red/emerald tags, clean white sans-serif.',
      },
      {
        shortZhLabel: '午夜深蓝杂志风结构拆解海报（圆形微距 + 引线）',
        palette: highContrast
          ? 'DEEP MIDNIGHT-NAVY / FOREST-GREEN EDITORIAL BACKGROUND + crisp product + 3 circular macro zooms with thin gold/white leader lines'
          : 'Clean studio architectural infographic',
        cameraAndComposition:
          'Editorial feature anatomy against a deep rich backdrop with 3 circular macro zooms pointing directly to the product’s true selling points from the form.',
        propsAndStory: 'Premium brand-agency graphic.',
        graphicTheme: 'Crisp white & gold typography on deep navy.',
      },
      {
        shortZhLabel: 'OURS vs OTHERS 品质与痛点对比卡',
        palette: 'CRISP PURE WHITE SPLIT: Left vibrant teal-green "OURS" (✓) vs Right muted charcoal-gray "OTHERS" (✗)',
        cameraAndComposition:
          '50/50 quality comparison contrasting our product’s key material/functional advantage on the left against a visibly inferior generic competitor on the right.',
        propsAndStory: 'Eliminates buyer hesitation.',
        graphicTheme: 'Teal-green checkmarks vs crimson X marks.',
      },
      {
        shortZhLabel: '对角斜切双视角核心卖点图',
        palette: 'CRISP LIGHT-GRAY STUDIO + BOLD BLACK & AMBER SWISS TYPOGRAPHY',
        cameraAndComposition: `Dynamic diagonal split combining an action close-up with a clean highlight badge (${loadText}).`,
        propsAndStory: 'Bold Swiss-style selling point showcase.',
        graphicTheme: 'Bold black typography with amber accent.',
      },
    ],
    dimension: [
      {
        shortZhLabel: '精准三维尺寸与规格参数白底图纸',
        palette: 'PURE #FFFFFF STUDIO WHITE + sharp matte black architectural lines',
        cameraAndComposition: `Complete uncropped product centered with >=20% white margins, exact edge-aligned arrows showing ONLY known real dimensions (${dimsText || 'provided dimensions'}) — NEVER draw blank "W: ____" underscores! Clean bottom spec table (${loadText} ${extraSpecText}).`,
        propsAndStory: 'Exact dimensional & spec reference.',
        graphicTheme: 'Swiss architectural black/slate lines.',
      },
      {
        shortZhLabel: '真实日常参照物比例对照图',
        palette: 'SOFT COOL ARCHITECTURAL GRAY STUDIO + crisp navy scale lines',
        cameraAndComposition: `Places the product beside a universally familiar real-world scale anchor suited to its true size, annotating ONLY known exact dimensions (${dimsText || 'provided specs'}) — ZERO blank underscores!`,
        propsAndStory: 'Intuitive size perception.',
        graphicTheme: 'Clean navy scale callouts.',
      },
      {
        shortZhLabel: '3步轻松上手/安装使用指南',
        palette: 'CLEAN OFF-WHITE + SAGE-GREEN & CHARCOAL 3-STEP WORKFLOW',
        cameraAndComposition:
          'Clean 3-step visual workflow demonstrating effortless setup and immediate everyday use.',
        propsAndStory: 'Removes friction and builds buyer confidence.',
        graphicTheme: 'Clean step cards & crisp icons.',
      },
    ],
    detail: [
      {
        shortZhLabel: '黑曜炭灰暗调聚光灯·材质工艺奢感特写',
        palette: highContrast
          ? 'DEEP MATTE CHARCOAL / OBSIDIAN STUDIO + dramatic warm spotlight'
          : 'Sculpted studio macro lighting',
        cameraAndComposition:
          'Apple-style dark-mode 3-panel macro strip zooming strictly into the REAL visible materials, textures, edges, and hardware of the uploaded product.',
        propsAndStory: 'High-end craftsmanship visual.',
        graphicTheme: 'Ultra-thin white leader lines on obsidian charcoal.',
      },
      {
        shortZhLabel: '纯白实验室三联实测细节图',
        palette: 'CRISP BRIGHT LABORATORY DAYLIGHT MACRO',
        cameraAndComposition:
          '3 vertical macro photo strips separated by thin white lines proving real material durability, key functional mechanism, and surface finish.',
        propsAndStory: 'Tactile proof of quality.',
        graphicTheme: 'Minimal crisp dark pills.',
      },
      {
        shortZhLabel: '2×2 材质纹理与工艺细节微距四宫格',
        palette: 'CLEAN NEUTRAL STUDIO MACRO DAYLIGHT',
        cameraAndComposition:
          '2x2 symmetrical macro collage highlighting 4 authentic physical details of the product with crisp 2-word captions.',
        propsAndStory: 'Close-up quality inspection.',
        graphicTheme: 'Minimal corner caption tags.',
      },
    ],
    usage: [
      {
        shortZhLabel: '三场景撞色联排 A+ 拼图',
        palette: highContrast
          ? 'THREE RADICALLY DIFFERENT COLOR PALETTES SIDE-BY-SIDE (Deep Emerald / Coastal Slate-Blue / Crisp Modern Gray)'
          : 'Three distinct bright environments side-by-side',
        cameraAndComposition:
          '16:9 widescreen 3-panel vertical triptych separated by thin white dividers showing 3 genuinely different real-world usage spaces tailored to this product.',
        propsAndStory: 'Multi-scenario versatility at a glance.',
        graphicTheme: 'Clean editorial headings.',
      },
      {
        shortZhLabel: '深色高级感品牌宣言 A+ 首图',
        palette: highContrast
          ? 'LEFT 38% DEEP FOREST-GREEN OR MIDNIGHT-NAVY PANEL with crisp white typography + RIGHT 62% sunlit hero environment'
          : 'Refined editorial split brand banner',
        cameraAndComposition:
          'Asymmetric luxury brand banner: bold 3-4 word tagline + 1 concise sentence + 3 clean labeled white icons on left; aspirational hero lifestyle photo on right.',
        propsAndStory: 'Flagship brand authority banner.',
        graphicTheme: 'Luxury white typography on deep solid block.',
      },
      {
        shortZhLabel: '实景展示 + 6 大适用场景/物品带字图标矩阵 A+',
        palette: 'CRISP MODERN OFF-WHITE + SLATE-TEAL REFINED LINE ICONS',
        cameraAndComposition:
          '16:9 split A+ banner: Left 55% authentic loaded/active lifestyle photo; Right 45% clean heading + 2x3 grid of thin minimalist icons WITH crisp readable labels under EVERY icon tailored specifically to this product.',
        propsAndStory: 'Scannable versatility overview.',
        graphicTheme: 'Thin-stroke slate-teal icons with readable text.',
      },
    ],
  };
}

function buildSlotSpecs(
  project: Project,
  config: PlanRequestConfig,
  existingGalleryTitles: string[]
): { profile: CategoryProfileId; slots: SlotSpec[] } {
  const profile = detectCategoryProfile(project);
  const highContrast = config.diversityMode !== 'brand_unified';
  const library = buildCategoryDirectives(profile, project, highContrast);
  const points =
    project.sellingPoints.length > 0
      ? project.sellingPoints
      : [
          'Durable Easy-Clean Construction',
          'Smart Space-Saving Organization',
          'Reliable Everyday Stability',
        ];

  const existingCountByCat = (cat: ShotCategory) =>
    existingGalleryTitles.filter((t) => t.startsWith(`${cat}:`)).length;

  const slots: SlotSpec[] = [];
  const pushCat = (category: ShotCategory, count: number) => {
    const directives = library[category];
    const offset = existingCountByCat(category);
    for (let i = 0; i < count; i++) {
      const idx = (offset + i) % directives.length;
      slots.push({
        category,
        catIndex: offset + i,
        aspectRatio: chooseRatio(category, offset + i, config.ratioMode),
        directive: directives[idx],
        focusSellingPoint:
          category === 'selling_point'
            ? points[(offset + i) % points.length]
            : undefined,
      });
    }
  };

  pushCat('scene', config.counts.scene);
  pushCat('selling_point', config.counts.selling_point);
  pushCat('dimension', config.counts.dimension);
  pushCat('detail', config.counts.detail);
  pushCat('usage', config.counts.usage);

  return { profile, slots };
}

function buildFallbackDraftForSlot(
  project: Project,
  refs: ReferenceImage[],
  slot: SlotSpec,
  profile: CategoryProfileId
): PlannedShotDraft {
  const lang = LANGUAGE_LABELS[project.language] || LANGUAGE_LABELS.en;
  const dimText = formatDimensionsText(
    project.dimensions,
    profile === 'large_furniture' || profile === 'shoe_storage'
  );
  const productName = project.name || 'this product';
  const refIds = pickReferenceIdsForCategory(slot.category, refs);
  const d = slot.directive;

  const fidelityRule =
    'STRICT PRODUCT FIDELITY: Match the exact physical geometry, tier/shelf/door/drawer count, material finish, color, and hardware visible in the uploaded white-background reference photo(s) without inventing extra tiers, doors, or drawers.';

  if (slot.category === 'scene') {
    return {
      title: `场景图 ${slot.catIndex + 1} · ${d.shortZhLabel}`,
      category: 'scene',
      aspectRatio: slot.aspectRatio,
      copyHeadline: '',
      copySubtext: '',
      prompt: [
        `High-converting ${project.platform} commercial lifestyle photograph of "${productName}".`,
        `COLOR PALETTE & ENVIRONMENT: ${d.palette}.`,
        `CAMERA & COMPOSITION: ${d.cameraAndComposition}`,
        `STORY & PROPS: ${d.propsAndStory}`,
        fidelityRule,
        'ABSOLUTE RULE: ZERO text, ZERO labels, ZERO icons, ZERO dimension arrows anywhere in this photo.',
        `Framing: ${slot.aspectRatio}.`,
      ].join(' '),
      referenceImageIds: refIds,
    };
  }

  const rawSp =
    slot.focusSellingPoint ||
    project.sellingPoints[slot.catIndex % Math.max(1, project.sellingPoints.length)] ||
    productName;
  const { headline, subtext } = splitSellingPoint(rawSp);

  return {
    title: `${slot.category === 'selling_point' ? '卖点图' : slot.category === 'dimension' ? '尺寸图' : slot.category === 'detail' ? '细节图' : 'A+横幅'} ${slot.catIndex + 1} · ${d.shortZhLabel}`,
    category: slot.category,
    aspectRatio: slot.aspectRatio,
    copyHeadline: slot.category === 'dimension' ? 'Product Dimensions' : headline,
    copySubtext: slot.category === 'dimension' ? dimText : subtext,
    prompt: [
      `High-converting ${project.platform} commercial graphic for "${productName}".`,
      `COLOR PALETTE & VISUAL SYSTEM: ${d.palette}.`,
      `COMPOSITION: ${d.cameraAndComposition}`,
      d.graphicTheme ? `GRAPHIC STYLE: ${d.graphicTheme}` : '',
      slot.category === 'dimension'
        ? `KNOWN EXACT DIMENSIONS: ${dimText || 'provided specs'}. CRITICAL: NEVER draw blank underscores like "W: ____" or empty placeholders!`
        : `FEATURE FOCUS: "${rawSp}". Headline: "${headline}". ${subtext ? `Subtext: "${subtext}".` : ''}`,
      slot.category === 'selling_point'
        ? 'STRICT RULE: NO measurement ruler arrows. Zero text typos.'
        : '',
      lang.instruction,
      fidelityRule,
      `Framing: ${slot.aspectRatio}.`,
    ]
      .filter(Boolean)
      .join(' '),
    referenceImageIds: refIds,
  };
}

function parseJsonArrayResilient(raw: string): Array<Record<string, unknown>> {
  const cleaned = raw
    .replace(/<\/?escape>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim();

  const fullMatch = cleaned.match(/\[[\s\S]*\]/);
  if (fullMatch) {
    try {
      const parsed = JSON.parse(fullMatch[0]);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      try {
        const fixed = fullMatch[0].replace(/,\s*([}\]])/g, '$1');
        const parsed = JSON.parse(fixed);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // fall through
      }
    }
  }

  const recovered: Array<Record<string, unknown>> = [];
  let depth = 0;
  let inString = false;
  let escape = false;
  let objStart = -1;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') {
      if (depth === 0) objStart = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0 && objStart !== -1) {
        try {
          const obj = JSON.parse(cleaned.slice(objStart, i + 1)) as Record<
            string,
            unknown
          >;
          if (obj && typeof obj === 'object' && obj.prompt) recovered.push(obj);
        } catch {
          // ignore
        }
        objStart = -1;
      }
    }
  }
  return recovered;
}

async function planChunkWithAi(
  project: Project,
  refs: ReferenceImage[],
  chunk: SlotSpec[],
  profile: CategoryProfileId,
  settings: AppSettings,
  diversityMode: 'high_contrast' | 'brand_unified',
  existingGalleryTitles: string[]
): Promise<PlannedShotDraft[]> {
  const lang = LANGUAGE_LABELS[project.language] || LANGUAGE_LABELS.en;
  const dimText = formatDimensionsText(
    project.dimensions,
    profile === 'large_furniture' || profile === 'shoe_storage'
  );

  const systemPrompt = `You are an elite cross-border e-commerce Creative Director specializing in ALL consumer categories (shoe racks, kitchen organizers, bathroom/closet storage, furniture, small appliances, home goods) hired specifically to KILL VISUAL HOMOGENIZATION.

Plan EXACTLY ${chunk.length} radically distinct image cards strictly tailored to THIS EXACT PRODUCT (${project.name}) and obeying each slot's assigned COLOR PALETTE, CAMERA RIG, PROP UNIVERSE, and GRAPHIC THEME.

Return ONLY a compact valid JSON array of ${chunk.length} objects (no markdown, no explanation, no <escape> tags).
Each object MUST have:
- "title": concise Chinese UI title highlighting the distinct palette & concept for this exact product
- "category": exact category from the slot
- "aspectRatio": exact aspectRatio from the slot
- "copyHeadline": punchy 2-5 word headline in ${lang.name} (MUST be "" for "scene" shots)
- "copySubtext": concise 5-12 word line in ${lang.name} (MUST be "" for "scene" shots)
- "prompt": sharp, concrete English image-edit prompt (90-140 words max) for gpt-image-2.6.

ABSOLUTE ANTI-HOMOGENIZATION & FACTUAL ACCURACY RULES:
1. ${diversityMode === 'high_contrast' ? 'MAXIMUM VISUAL CONTRAST: Strictly follow each slot\'s distinct wall/backdrop color (deep forest green, midnight navy, cool concrete gray, dusty coastal blue, obsidian dark charcoal, pure white) and distinct prop universe native to this exact product category. NEVER repeat the same wall color or same props across cards!' : 'Cohesive brand palette while strictly varying camera angles, crops, human interactions, and graphic layouts.'}
2. STRICT PRODUCT FIDELITY & ZERO HALLUCINATED SPECS: Match the exact physical geometry, tier/layer/door/drawer count, material, and hardware from the uploaded reference photos. NEVER invent fake specs, fake weight ratings, or components not present in the product info.
3. ZERO BLANK PLACEHOLDERS: NEVER output blank underscores like "W: ____" or "H: ____" in dimension diagrams; only annotate known exact numbers (${dimText || 'provided specs'}).
4. ICON LABELS: Whenever a graphic includes icons, EVERY icon MUST have a crisp readable 1-2 word ${lang.name} label underneath tailored to this exact product.
5. PURE SCENES: All "scene" prompts MUST state ZERO text, ZERO labels, ZERO icons, ZERO dimension arrows.`;

  const userPrompt = JSON.stringify({
    productName: project.name,
    category: project.category,
    detectedVertical: profile,
    platform: project.platform,
    outputLanguage: lang.name,
    sellingPoints: project.sellingPoints,
    dimensions: dimText || 'Not specified',
    extraNotes: project.extraNotes,
    avoidRepeatingExistingCards: existingGalleryTitles.slice(-12),
    slots: chunk.map((s, idx) => ({
      slotNumber: idx + 1,
      category: s.category,
      aspectRatio: s.aspectRatio,
      requiredConcept: s.directive.shortZhLabel,
      requiredColorPalette: s.directive.palette,
      requiredCameraAndLayout: s.directive.cameraAndComposition,
      requiredPropsAndStory: s.directive.propsAndStory,
      requiredGraphicTheme: s.directive.graphicTheme || '',
      focusSellingPoint: s.focusSellingPoint || '',
    })),
  });

  const raw = await callTextCompletion(settings, systemPrompt, userPrompt);
  const parsed = parseJsonArrayResilient(raw);
  if (parsed.length === 0) {
    throw new Error(`AI 策划未返回有效 JSON 数组（响应片段：${raw.slice(0, 120)}）`);
  }

  return chunk.map((slot, idx) => {
    const item = parsed[idx];
    if (!item || !item.prompt) {
      return buildFallbackDraftForSlot(project, refs, slot, profile);
    }
    return {
      title: String(
        item.title ||
          buildFallbackDraftForSlot(project, refs, slot, profile).title
      ),
      category: slot.category,
      aspectRatio: slot.aspectRatio,
      copyHeadline:
        slot.category === 'scene' ? '' : String(item.copyHeadline || ''),
      copySubtext:
        slot.category === 'scene' ? '' : String(item.copySubtext || ''),
      prompt: String(item.prompt),
      referenceImageIds: pickReferenceIdsForCategory(slot.category, refs),
    };
  });
}

export async function planProjectShots(
  project: Project,
  refs: ReferenceImage[],
  config: PlanRequestConfig,
  settings: AppSettings,
  existingGalleryTitles: string[] = []
): Promise<{
  drafts: PlannedShotDraft[];
  source: 'ai' | 'template';
  note?: string;
}> {
  const diversityMode = config.diversityMode || 'high_contrast';
  const { profile, slots } = buildSlotSpecs(
    project,
    config,
    existingGalleryTitles
  );
  if (slots.length === 0) {
    return { drafts: [], source: 'template' };
  }

  if (!settings.useAiPlanner) {
    return {
      drafts: slots.map((s) =>
        buildFallbackDraftForSlot(project, refs, s, profile)
      ),
      source: 'template',
    };
  }

  const CHUNK_SIZE = 4;
  const chunks: SlotSpec[][] = [];
  for (let i = 0; i < slots.length; i += CHUNK_SIZE) {
    chunks.push(slots.slice(i, i + CHUNK_SIZE));
  }

  const results: PlannedShotDraft[][] = new Array(chunks.length);
  let aiChunksSucceeded = 0;
  const errors: string[] = [];

  const MAX_PLAN_CONCURRENCY = 2;
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < chunks.length) {
      const idx = nextIdx;
      nextIdx += 1;
      try {
        results[idx] = await planChunkWithAi(
          project,
          refs,
          chunks[idx],
          profile,
          settings,
          diversityMode,
          existingGalleryTitles
        );
        aiChunksSucceeded += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Planner] Chunk ${idx + 1}/${chunks.length} failed:`, msg);
        errors.push(msg);
        results[idx] = chunks[idx].map((s) =>
          buildFallbackDraftForSlot(project, refs, s, profile)
        );
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(MAX_PLAN_CONCURRENCY, chunks.length) },
      () => worker()
    )
  );

  const drafts = results.flat();

  if (aiChunksSucceeded === chunks.length) {
    return { drafts, source: 'ai' };
  }
  if (aiChunksSucceeded > 0) {
    return {
      drafts,
      source: 'ai',
      note: `共 ${chunks.length} 组策划中 ${aiChunksSucceeded} 组由 AI 策划完成，其余已自动补齐品类专属高反差模板`,
    };
  }
  return {
    drafts,
    source: 'template',
    note: `AI 文本策划暂未响应，已使用品类专属高反差模板生成方案（${errors[0]?.slice(0, 100) || '请求超时'}）`,
  };
}

export function buildLocalEditPrompt(params: {
  project: Project;
  originalPrompt: string;
  suggestion: string;
  hasMask: boolean;
  maskRegionHint?: string;
  keepProductReference: boolean;
}): string {
  const lang = LANGUAGE_LABELS[params.project.language] || LANGUAGE_LABELS.en;
  const parts: string[] = [];

  if (params.hasMask) {
    parts.push(
      `Precision local inpainting edit on the provided e-commerce product image. Modify ONLY the designated masked region${params.maskRegionHint ? ` (${params.maskRegionHint})` : ''} according to the user's instruction while keeping everything outside that region completely unchanged and seamlessly blending lighting, shadows, perspective, and textures.`
    );
  } else {
    parts.push(
      `Targeted local refinement of the provided e-commerce product image. Keep the overall composition, camera framing, and untouched elements consistent, applying ONLY the user's requested adjustment.`
    );
  }

  parts.push(`USER ADJUSTMENT REQUEST: ${params.suggestion}`);

  if (params.keepProductReference) {
    parts.push(
      `PRODUCT FIDELITY: Maintain exact product shape, color, texture, details, and proportions consistent with the original product reference.`
    );
  }

  parts.push(
    `If any text is added or edited, follow target language (${lang.name}): ${lang.instruction}`
  );

  if (params.originalPrompt) {
    parts.push(
      `Original creative context for reference: ${params.originalPrompt.slice(0, 500)}`
    );
  }

  return parts.join('\n');
}
