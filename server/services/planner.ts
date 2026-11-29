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

function isFurnitureLike(project: Project): boolean {
  const hay = `${project.name} ${project.category} ${project.sellingPoints.join(' ')}`.toLowerCase();
  return /(cabinet|sideboard|buffet|table|desk|chair|sofa|shelf|bookcase|wardrobe|dresser|credenza|furniture|柜|桌|椅|沙发|家具)/.test(
    hay
  );
}

export function formatDimensionsText(
  d: DimensionsSpec,
  furnitureStyle = false
): string {
  const parts: string[] = [];
  const lLabel = furnitureStyle ? 'W' : 'L';
  const wLabel = furnitureStyle ? 'D' : 'W';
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

/**
 * High-contrast, non-repeating creative library designed specifically to eliminate visual homogenization.
 * Every single slot gets a radically different color palette, camera rig, lighting mood, prop universe, and graphic language!
 */
function buildSlotSpecs(
  project: Project,
  config: PlanRequestConfig,
  existingGalleryTitles: string[]
): SlotSpec[] {
  const furniture = isFurnitureLike(project);
  const highContrast = config.diversityMode !== 'brand_unified';
  const points =
    project.sellingPoints.length > 0
      ? project.sellingPoints
      : [
          'Waterproof & Easy-to-Clean Finish',
          'Ample Organized Storage Capacity',
          'Heavy-Duty Durable Construction',
        ];

  const sceneDirectives: CreativeDirective[] = furniture
    ? [
        {
          shortZhLabel: '深墨绿墙面轻奢酒柜/晚宴吧台（高反差暗调撞色）',
          palette: highContrast
            ? 'DEEP FOREST-EMERALD / DARK SAGE WAINSCOTING WALL + warm brass sconces + dark walnut floor (dramatic high-contrast backdrop making the cabinet POP!)'
            : 'Refined warm editorial lighting with rich architectural contrast',
          cameraAndComposition:
            '35-degree right-side oblique perspective, evening cocktail-hour warm ambient glow, crystal wine glasses, whiskey decanter, brass cocktail shaker, marble tray with figs & grapes, NO coffee machine, NO olive branch vase.',
          propsAndStory:
            'Upscale home bar & dinner-party entertaining story with rich depth and warm dramatic shadows.',
        },
        {
          shortZhLabel: '真实家庭与宠物日常客厅（广角大景深·人宠互动抓拍）',
          palette: highContrast
            ? 'COOL NORDIC LIGHT-GRAY PLASTER WALL + navy/charcoal textile accents + pale ash wood floor + crisp overcast daylight'
            : 'Bright airy transitional living room with natural daylight',
          cameraAndComposition:
            '24mm WIDE-ANGLE FULL-ROOM CANDID SHOT pulled far back (product occupies ~38% of frame along the wall). A golden retriever naps peacefully on a patterned blue-and-ivory rug in the foreground while a young homeowner in a denim shirt opens one cabinet door to take out ceramic dinner plates; large mounted TV or gallery frames above.',
          propsAndStory:
            'Authentic lived-in American family home — completely eliminates the sterile AI showroom look!',
        },
        {
          shortZhLabel: '纯 90° 垂直俯拍台面早午餐与咖啡工作角（平面构图）',
          palette: highContrast
            ? 'CRISP MODERN MONOCHROME & BOTANICAL GREEN (clean white tabletop + matte black espresso kettle + fresh blueberries/croissants + linen napkin + silver laptop corner)'
            : 'Clean modern overhead editorial daylight',
          cameraAndComposition:
            'STRICT 90-DEGREE TOP-DOWN FLAT-LAY PHOTOGRAPH looking straight down onto the cabinet surface and ONE partially pulled-out top drawer showing neat silverware. Completely breaks vertical wall photography!',
          propsAndStory:
            'Sunday morning brunch & tabletop workspace flat-lay emphasizing spacious surface depth.',
        },
        {
          shortZhLabel: '清新北欧海盐蓝入户玄关（圆镜+穿鞋凳+自然窗光）',
          palette: highContrast
            ? 'SOFT COASTAL DUSTY-BLUE / SLATE-BLUE WALL + terracotta & matte black accents + terrazzo/light stone entryway tile floor'
            : 'Bright welcoming coastal entryway daylight',
          cameraAndComposition:
            'Left-to-right diagonal hallway view showing the cabinet as an entryway console beneath a bold black-framed arched mirror, sculptural black ceramic lamp, woven catch-all tray with car keys & sunglasses, and an upholstered bench nearby. ZERO kitchen appliances.',
          propsAndStory:
            'Stylish entryway drop-zone demonstrating multi-room versatility beyond kitchen/dining.',
        },
        {
          shortZhLabel: '45° 极端近景俯拍双抽屉拉开内部收纳（局部裁切）',
          palette:
            'CRISP HIGH-KEY BRIGHT WHITE + natural bamboo organizers + stainless steel cutlery + colorful spice jars (NO dull beige)',
          cameraAndComposition:
            'EXTREME 45-DEGREE CLOSE-UP looking steeply into TWO pulled-open top drawers (DO NOT show the full cabinet). Tight crop showcasing real drawer capacity and smooth craftsmanship.',
          propsAndStory:
            'Tactile storage close-up proving practical everyday organization.',
        },
        {
          shortZhLabel: '现代工业风微水泥开放厨房（不锈钢家电+黑框玻璃门）',
          palette: highContrast
            ? 'COOL ARCHITECTURAL CONCRETE-GRAY WALL + matte black steel-framed glass doors + vibrant green monstera leaves + stainless steel kitchenware'
            : 'Bright modern architectural kitchen with clean neutral lines',
          cameraAndComposition:
            'Wide eye-level kitchen view with cabinet doors half-open showcasing colorful Le Creuset-style enamel Dutch oven, stacked white stoneware, and glass canisters, paired with a modern brushed-steel toaster oven on top.',
          propsAndStory:
            'Contemporary culinary workspace with crisp cool-toned contrast.',
        },
      ]
    : [
        {
          shortZhLabel: '深色高反差影棚主氛围图（聚光灯质感大片）',
          palette: highContrast
            ? 'DEEP SLATE-CHARCOAL & WARM BRONZE DRAMATIC STUDIO LIGHTING (high-contrast luxury editorial look)'
            : 'Clean modern editorial lighting',
          cameraAndComposition:
            'Dramatic 3/4 hero angle with sculpted rim lighting and rich surface reflections, zero clutter.',
          propsAndStory: 'Luxury flagship hero product photography.',
        },
        {
          shortZhLabel: '真实人物日常交互抓拍（自然生活感）',
          palette:
            'COOL MODERN DAYLIGHT + vibrant natural textures and authentic real-world environment',
          cameraAndComposition:
            'Candid 45-degree side perspective with a real person naturally using/holding the product in motion, shallow depth of field.',
          propsAndStory: 'Authentic everyday human-scale usage story.',
        },
        {
          shortZhLabel: '90° 纯垂直俯拍平铺美学（Flat-Lay 构图）',
          palette:
            'CRISP HIGH-KEY ARCHITECTURAL STONE & FRESH GREENERY',
          cameraAndComposition:
            'Strict 90-degree overhead flat-lay arranging the product alongside curated daily companion items.',
          propsAndStory: 'Magazine flat-lay storytelling.',
        },
        {
          shortZhLabel: '广角大空间完整环境融入图（主体占比 40%）',
          palette:
            'WARM GOLDEN-HOUR ARCHITECTURAL INTERIOR WITH DEEP PERSPECTIVE',
          cameraAndComposition:
            'Wide 24mm establishing shot placing the product naturally off-center inside a complete real space.',
          propsAndStory: 'Full environment context.',
        },
      ];

  const spDirectives: CreativeDirective[] = [
    {
      shortZhLabel: 'BEFORE / AFTER 杂乱变整洁强冲击对比图',
      palette:
        'SPLIT HIGH-CONTRAST: Left cool desaturated chaotic messy counter ("BEFORE: Cluttered & Disorganized" with red tag) vs Right crisp vibrant sunlit organized product ("AFTER: Neat & Effortless" with emerald-green tag)',
      cameraAndComposition:
        '50/50 side-by-side real-life transformation split! Left shows a messy cramped kitchen counter overflowing with mugs, cereal boxes, dishes, and utensils; Right shows EVERYTHING neatly stored inside & neatly styled on top of our exact product.',
      propsAndStory:
        'Instant emotional before/after payoff that drives clicks and conversions.',
      graphicTheme: 'Bold red/emerald split transformation tags, crisp white sans-serif.',
    },
    {
      shortZhLabel: '深海军蓝/墨绿杂志风结构拆解海报（告别橙白模板）',
      palette: highContrast
        ? 'DEEP MIDNIGHT-NAVY / FOREST-GREEN EDITORIAL BACKGROUND + crisp white product cutout + thin gold/white leader lines'
        : 'Clean studio architectural layout with refined contrast',
      cameraAndComposition:
        'High-fashion magazine infographic: product shown with 2 doors open and 1 top horizontal drawer pulled smoothly out (strictly TRUE single horizontal row of top drawers — NEVER stacked drawers!) floating cleanly against a rich deep-navy or forest-green editorial canvas, with 3 crisp thin white circular macro zooms & straight leader lines.',
      propsAndStory:
        'Premium designer graphic totally distinct from white/beige cards.',
      graphicTheme: 'White & champagne-gold typography on rich dark architectural background.',
    },
    {
      shortZhLabel: 'OURS vs OTHERS 痛点实测对比卡（防水抗刮 vs 竞品起皮）',
      palette:
        'CRISP PURE WHITE SPLIT: Left vibrant teal-green "OURS" column (✓) vs Right muted charcoal-gray "OTHERS" column (✗)',
      cameraAndComposition:
        '50/50 split comparison focusing on material durability & easy cleaning: Left shows a close-up hand wiping crystal-clear water beads effortlessly off our smooth painted surface; Right shows an inferior bare particleboard competitor swollen, stained, and peeling.',
      propsAndStory: 'Visual quality proof eliminating buyer fear of cheap furniture.',
      graphicTheme: 'Teal-green checkmarks vs crimson X marks on crisp white.',
    },
    {
      shortZhLabel: '对角斜切双视角高承重卖点图（450 lbs 结构力证）',
      palette:
        'CRISP STUDIO LIGHT-GRAY + BOLD BLACK & AMBER TYPOGRAPHY (industrial strength aesthetic)',
      cameraAndComposition:
        'Dynamic diagonal white slash dividing an elevated 30° close-up of heavy appliances (espresso machine + microwave + cast-iron Dutch oven) resting effortlessly on top from a straight-on open-door view loaded with heavy dishware below, anchored by a bold clean "450 lbs" load badge.',
      propsAndStory: 'Heavy-duty strength proof.',
      graphicTheme: 'Modern Swiss bold black typography with subtle amber accent.',
    },
    {
      shortZhLabel: '4 宫格多元生活场景卖点图（一物多用功能矩阵）',
      palette:
        '4 DISTINCT COLOR-CODED MINI-SCENES (Emerald Bar / Coastal Entry / Cool Gray Living / Crisp White Kitchen)',
      cameraAndComposition:
        'Clean 2x2 photographic grid showing 4 completely different functional uses in 4 different room color palettes, each with a sleek minimal pill badge.',
      propsAndStory: 'Maximizes perceived value across every room in the house.',
      graphicTheme: 'Sleek translucent dark glass pills with crisp white text.',
    },
  ];

  const dimDirectives: CreativeDirective[] = [
    {
      shortZhLabel: '精准外径尺寸 + 分区承重规格表（纯白技术图纸）',
      palette: 'PURE #FFFFFF STUDIO WHITE + razor-sharp matte black & charcoal drafting lines',
      cameraAndComposition:
        'Complete uncropped product centered with >=20% white margin, exact outer-edge architectural measurement arrows (ONLY real provided dimensions — NEVER draw blank "W: ____" underscores!), clean bottom specification table + single drawer isometric diagram.',
      propsAndStory: 'Precision technical reference sheet.',
      graphicTheme: 'Minimalist Swiss architectural drafting style (black/slate).',
    },
    {
      shortZhLabel: '真人身高与家居比例实景对照图（直观感知大小）',
      palette: 'SOFT COOL ARCHITECTURAL GRAY STUDIO BACKDROP + crisp navy/black scale lines',
      cameraAndComposition:
        'HUMAN & ROOM SCALE COMPARISON GRAPHIC: Shows a realistic stylish adult (5\'6" / 168cm) standing casually beside the cabinet so buyers immediately feel its true waist/chest height (36") and generous 60" span (e.g. fitting cleanly under a 65" wall-mounted TV or beside a standard dining chair). ONLY label the exact known exterior numbers — ZERO blank underscores!',
      propsAndStory: 'Eliminates "is it too small or too big?" buyer hesitation.',
      graphicTheme: 'Clean slate-navy scale silhouette & crisp metric/imperial callout.',
    },
    {
      shortZhLabel: '稳固结构与轻松组装亮点图（防倾倒+清晰配件步骤）',
      palette: 'CLEAN OFF-WHITE + SAGE-GREEN & CHARCOAL MODERN INFOGRAPHIC',
      cameraAndComposition:
        '3-step visual reassurance strip + clean product cutaway: Step 1 Labeled Parts & Clear Manual, Step 2 Two-Person Quick Assembly, Step 3 Secure Anti-Tip Wall Anchor Installed — zero blank dimension lines!',
      propsAndStory: 'Overcomes the #1 furniture objection on Amazon (fear of hard assembly).',
      graphicTheme: 'Clean modern icon workflow cards.',
    },
  ];

  const detailDirectives: CreativeDirective[] = [
    {
      shortZhLabel: '暗调聚光灯苹果风五金与工艺特写（深炭灰高级质感）',
      palette: highContrast
        ? 'DEEP MATTE CHARCOAL / OBSIDIAN STUDIO BACKGROUND + dramatic warm rim spotlight highlighting brushed brass & crisp bevels'
        : 'Sculpted directional studio close-up lighting',
      cameraAndComposition:
        'Ultra-luxury Apple/Dyson-style dark-mode 3-panel vertical strip or hero macro composition focusing on metallic handle sheen, precision-beveled shaker panel edges, and solid thick tabletop craftsmanship (stay strictly faithful to the exact exterior hinges & handles visible in the reference photo!).',
      propsAndStory: 'Instantly elevates perceived brand price tier by $200+.',
      graphicTheme: 'Ultra-thin white hairline callouts on dark charcoal.',
    },
    {
      shortZhLabel: '实测痛点细节三联图（防倾倒安全带 + 疏水珠实测 + 静音门吸）',
      palette: 'CRISP BRIGHT LABORATORY-CLEAN DAYLIGHT MACRO',
      cameraAndComposition:
        '3 vertical edge-to-edge macro photo strips separated by thin white lines: Left = white nylon anti-tip wall safety strap securely screwed into wall & cabinet back; Center = crisp close-up of clean beveled door corner & magnetic catch; Right = macro close-up of glossy water droplets beading cleanly on the waterproof painted top.',
      propsAndStory: 'Tactile proof of durability, safety, and waterproof quality.',
      graphicTheme: 'Zero clutter or tiny crisp dark pill captions.',
    },
    {
      shortZhLabel: '2×2 材质纹理与开合细节微距四宫格',
      palette: 'CLEAN NEUTRAL STUDIO MACRO DAYLIGHT',
      cameraAndComposition:
        '2x2 symmetrical macro close-up collage: 1) Smooth painted wood grain corner, 2) Brushed gold bar handle macro, 3) Single pulled-open top drawer side-view showing solid box build (NO extra stacked drawers!), 4) Interior sturdy shelf closeup.',
      propsAndStory: 'Comprehensive close-up quality inspection.',
      graphicTheme: 'Minimal crisp corner tags.',
    },
  ];

  const usageDirectives: CreativeDirective[] = [
    {
      shortZhLabel: '三风格撞色空间联排 A+（墨绿酒廊 | 海盐蓝玄关 | 现代灰客厅）',
      palette: highContrast
        ? 'THREE RADICALLY DIFFERENT ROOM COLOR PALETTES SIDE-BY-SIDE: Panel 1 Deep Emerald Dining/Bar | Panel 2 Coastal Slate-Blue Entryway | Panel 3 Crisp Modern Cool-Gray Living Room'
        : 'Three bright distinct interior rooms side-by-side',
      cameraAndComposition:
        '16:9 widescreen 3-panel vertical triptych separated by thin white dividers with bold clean room titles ("DINING BAR" | "ENTRYWAY" | "LIVING ROOM") — ZERO repeated beige rooms!',
      propsAndStory: 'High-impact visual variety in a single panoramic A+ module.',
      graphicTheme: 'Clean editorial serif/sans room titles.',
    },
    {
      shortZhLabel: '深色高级感品牌宣言 A+ 首图（藏蓝/森林绿分屏画报）',
      palette: highContrast
        ? 'LEFT 38% RICH DEEP FOREST-GREEN OR MIDNIGHT-NAVY PANEL with crisp cream/white luxury typography + RIGHT 62% sunlit architectural room photo with natural dining/living depth'
        : 'Refined editorial split brand banner',
      cameraAndComposition:
        'Asymmetric luxury brand magazine banner: bold 3-4 word brand headline + 1 short poetic line + 3 tiny clean white icons with crisp labels underneath on the deep-colored left panel; wide architectural room view on the right.',
      propsAndStory: 'Anchor flagship brand header for Amazon A+ Content.',
      graphicTheme: 'Luxury editorial white typography on deep solid color block.',
    },
    {
      shortZhLabel: '全开门真结构满载 + 精致带字 6 图标清单 A+ 横幅',
      palette: 'CRISP MODERN OFF-WHITE + SLATE-TEAL ACCENT ICONS (thin refined stroke weight)',
      cameraAndComposition:
        '16:9 split A+ banner: Left 55% shows the EXACT 4-door (2 wide double-door compartments, NEVER 3 compartments!) cabinet with doors swung open neatly packed with tableware, coffee gear, and baskets; Right 45% has clean heading + 2x3 grid of thin minimalist icons WITH crisp readable English labels under EVERY icon (Coffee Maker, Dinnerware, Cookware, Linens, Glassware, Pantry).',
      propsAndStory: 'Clear functional utility overview with accurate door structure.',
      graphicTheme: 'Refined thin-stroke slate-teal icons with clear text labels.',
    },
  ];

  // Rotate starting offset based on how many shots already exist in the project so second batches don't repeat batch 1!
  const existingCountByCat = (cat: ShotCategory) =>
    existingGalleryTitles.filter((t) => t.startsWith(`${cat}:`)).length;

  const slots: SlotSpec[] = [];
  const pushCat = (
    category: ShotCategory,
    count: number,
    directives: CreativeDirective[]
  ) => {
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

  pushCat('scene', config.counts.scene, sceneDirectives);
  pushCat('selling_point', config.counts.selling_point, spDirectives);
  pushCat('dimension', config.counts.dimension, dimDirectives);
  pushCat('detail', config.counts.detail, detailDirectives);
  pushCat('usage', config.counts.usage, usageDirectives);

  return slots;
}

function buildFallbackDraftForSlot(
  project: Project,
  refs: ReferenceImage[],
  slot: SlotSpec
): PlannedShotDraft {
  const lang = LANGUAGE_LABELS[project.language] || LANGUAGE_LABELS.en;
  const furniture = isFurnitureLike(project);
  const dimText = formatDimensionsText(project.dimensions, furniture);
  const productName = project.name || 'this product';
  const refIds = pickReferenceIdsForCategory(slot.category, refs);
  const d = slot.directive;

  const fidelityRule =
    'STRICT PRODUCT FIDELITY: Preserve exact exterior structure, door count, single horizontal row of drawers (NEVER invent vertically stacked drawers or wrong door counts), exact handle & exposed hinge style, and finish color from the reference photo(s).';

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
          const obj = JSON.parse(cleaned.slice(objStart, i + 1)) as Record<string, unknown>;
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
  settings: AppSettings,
  diversityMode: 'high_contrast' | 'brand_unified',
  existingGalleryTitles: string[]
): Promise<PlannedShotDraft[]> {
  const lang = LANGUAGE_LABELS[project.language] || LANGUAGE_LABELS.en;
  const furniture = isFurnitureLike(project);
  const dimText = formatDimensionsText(project.dimensions, furniture);

  const systemPrompt = `You are an elite cross-border e-commerce Creative Director hired specifically to KILL VISUAL HOMOGENIZATION.
The user hates AI listing batches where every card has the same beige wall, same coffee machine, same olive-branch vase, same wooden floor, and same orange-brown poster font!

Plan EXACTLY ${chunk.length} radically distinct image cards strictly obeying each slot's assigned COLOR PALETTE, CAMERA RIG, PROP UNIVERSE, and GRAPHIC THEME.

Return ONLY a compact valid JSON array of ${chunk.length} objects (no markdown, no explanation, no <escape> tags).
Each object MUST have:
- "title": concise Chinese UI title highlighting the distinct palette & concept (e.g. "深墨绿墙面轻奢酒柜晚宴", "杂乱vs整洁 BEFORE/AFTER 对比", "暗调聚光灯苹果风五金特写")
- "category": exact category from the slot
- "aspectRatio": exact aspectRatio from the slot
- "copyHeadline": punchy 2-5 word headline in ${lang.name} (MUST be "" for "scene" shots)
- "copySubtext": concise 5-12 word line in ${lang.name} (MUST be "" for "scene" shots)
- "prompt": sharp, visual English image-edit prompt (90-140 words max) for gpt-image-2.6.

ABSOLUTE ANTI-HOMOGENIZATION & QUALITY RULES:
1. ${diversityMode === 'high_contrast' ? 'MAXIMUM VISUAL CONTRAST: Strictly follow each slot\'s distinct wall/backdrop color (deep forest green, midnight navy, cool concrete gray, dusty coastal blue, obsidian dark charcoal, pure white) and distinct prop universe. NEVER repeat the same beige wall + cream espresso machine + olive-branch vase + jute rug across cards!' : 'Cohesive brand palette while strictly varying camera angles, crops, human/pet activity, and graphic structures.'}
2. STRICT STRUCTURAL ACCURACY: Preserve exact door count, compartment layout, single horizontal row of top drawers (NEVER draw vertically stacked drawers or wrong door count!), and exact handle/hinge style from the reference photos.
3. ZERO BLANK PLACEHOLDERS: NEVER output blank underscores like "W: ____" or "H: ____" in dimension diagrams; only annotate known exact numbers (${dimText || 'provided specs'}).
4. ICON LABELS: Whenever a graphic includes icons, EVERY icon MUST have a crisp readable 1-2 word ${lang.name} label underneath.
5. PURE SCENES: All "scene" prompts MUST state ZERO text, ZERO labels, ZERO icons, ZERO dimension arrows.`;

  const userPrompt = JSON.stringify({
    productName: project.name,
    category: project.category,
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
      return buildFallbackDraftForSlot(project, refs, slot);
    }
    return {
      title: String(
        item.title || buildFallbackDraftForSlot(project, refs, slot).title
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
  const slots = buildSlotSpecs(project, config, existingGalleryTitles);
  if (slots.length === 0) {
    return { drafts: [], source: 'template' };
  }

  if (!settings.useAiPlanner) {
    return {
      drafts: slots.map((s) => buildFallbackDraftForSlot(project, refs, s)),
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
          buildFallbackDraftForSlot(project, refs, s)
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
      note: `共 ${chunks.length} 组策划中 ${aiChunksSucceeded} 组由 AI 策划完成，其余已自动补齐高反差差异化模板`,
    };
  }
  return {
    drafts,
    source: 'template',
    note: `AI 文本策划暂未响应，已使用高反差差异化模板生成方案（${errors[0]?.slice(0, 100) || '请求超时'}）`,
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
