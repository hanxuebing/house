import { eventDisabledReasons } from './event-reasons';
import type { NativeRuntime } from '@district17/survival-engine';
import { usesStarterFuel } from '../native-controls';
import { explorationUnlock } from '../opening-guidance';
import { ROUTE_COST } from '../domain/interactions';
import type { ButtonHelp, ButtonHelpContext, ButtonHelpResolver } from './types';
import { itemHelpDescriptions } from './item-help';

const clean = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();
const numeric = (value: unknown): number | undefined => {
  const result = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(result) ? result : undefined;
};
const record = (value: unknown): Record<string, unknown> | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const numberField = (value: unknown, key: string): number | undefined => numeric(record(value)?.[key]);
const RESOURCE_KEYS = ['wood', 'fur', 'meat', 'cured meat', 'bait', 'scales', 'teeth', 'leather', 'cloth', 'iron', 'coal', 'sulphur', 'steel', 'bullets', 'energy cell', 'alien alloy', 'torch', 'medicine', 'hypo', 'stim', 'charm', 'water', 'hp', ...Object.keys(itemHelpDescriptions)];

/** Read a detached clone: native tooltip costs and cooldowns must not become the title. */
function labelOf(target: HTMLElement): string {
  const source = target.querySelector('.field-action-label') ?? target;
  const clone = source.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.tooltip, .cooldown, .purchase-feedback, .field-action-state, .field-progress, .workspace-state, #dropMenu, .damageText, input, textarea, svg, [aria-hidden="true"]').forEach(node => node.remove());
  return clean(clone.textContent) || clean(target.getAttribute('aria-label'));
}

function meta(context: ButtonHelpContext, target: HTMLElement, key: string): unknown {
  // Getter only. Do not invoke a native handler, availability callback or boosted callback.
  return context.jquery?.(target).data(key) as unknown;
}

interface Cost { label: string; amount: number; key?: string }
function resourceKey(label: string, native: NativeRuntime): string | undefined {
  const candidates = new Set([...RESOURCE_KEYS, ...Object.keys(native.State.stores ?? {}), ...Object.keys(native.Path.outfit ?? {})]);
  return [...candidates].find(key => key === label || native.translate(key) === label);
}

function costsOf(target: HTMLElement, native?: NativeRuntime): Cost[] {
  const labels = [...target.querySelectorAll('.tooltip .row_key')];
  const values = [...target.querySelectorAll('.tooltip .row_val')];
  return labels.flatMap((node, index): Cost[] => {
    const label = clean(node.textContent), amount = numeric(values[index]?.textContent);
    return label && amount !== undefined && amount >= 0 ? [{ label, amount, key: native ? resourceKey(label, native) : undefined }] : [];
  });
}

function inventoryAmount(context: ButtonHelpContext, key: string): number | undefined {
  const native = context.native;
  if (!native) return undefined;
  if (key === 'water') return numeric(native.World.water);
  if (key === 'hp') return numeric(native.World.health);
  const inventory = native.Engine.activeModule === native.World ? native.Path.outfit : native.State.stores;
  return numeric(inventory?.[key]) ?? 0;
}

function resolvedNativeNode(target: HTMLElement, context: ButtonHelpContext): HTMLElement {
  const id = target.id === 'field-fire' ? Number(context.native?.State.game?.fire?.value) > 0 || context.ui?.actions.fire.label === '添柴' ? 'stokeButton' : 'lightButton'
    : target.id === 'field-gather' ? 'gatherButton' : target.id === 'field-traps' ? 'trapsButton' : '';
  return id ? target.ownerDocument.getElementById(id) ?? target : target;
}

function rowLabel(row: Element, fallback: string): string {
  const key = [...row.children].find(node => node.classList.contains('row_key'));
  return clean(key?.textContent) || fallback;
}

function rowHelp(target: HTMLElement, context: ButtonHelpContext): ButtonHelp | null {
  const worker = target.closest('.workerRow'), outfit = target.closest('.outfitRow');
  const arrow = target.matches('.upBtn,.dnBtn,.upManyBtn,.dnManyBtn');
  if ((!worker && !outfit) || (!arrow && !target.matches('.workerRow'))) return null;
  const row = worker ?? outfit!;
  const key = row.getAttribute('key') ?? '';
  const name = rowLabel(row, context.native?.translate(key) || key || '这一项');
  const increase = target.matches('.upBtn,.upManyBtn'), amount = target.matches('.upManyBtn,.dnManyBtn') ? 10 : 1;
  const details: string[] = [];
  if (worker) {
    const assigned = numeric(context.native?.State.game?.workers?.[key]);
    const population = numeric(context.native?.State.game?.population);
    const workers = context.native?.State.game?.workers;
    const gatherers = population === undefined ? undefined : Math.max(0, population - Object.values(workers ?? {}).reduce<number>((sum, count) => sum + (numeric(count) ?? 0), 0));
    if (!arrow) {
      const production = [...row.querySelectorAll('.tooltip .storeRow')].map(node => `${clean(node.querySelector('.row_key')?.textContent)} ${clean(node.querySelector('.row_val')?.textContent)}`.trim()).filter(Boolean);
      const count = key === 'gatherer' ? gatherers : assigned;
      return { title: name, description: production.length ? '每人收支：' + production.join('；') + '。' : '当前居民岗位。',
        details: count === undefined ? [] : [`当前人数：${count}人。`] };
    }
    if (increase && gatherers !== undefined) details.push(`当前可调配收集员：${gatherers}人；这次最多增加${Math.min(amount, gatherers)}人。`);
    if (!increase && assigned !== undefined) details.push(`当前该工种：${assigned}人；这次最多调回${Math.min(amount, assigned)}人。`);
    const production = [...row.querySelectorAll('.tooltip .storeRow')].map(node => `${clean(node.querySelector('.row_key')?.textContent)} ${clean(node.querySelector('.row_val')?.textContent)}`.trim()).filter(Boolean);
    if (production.length) details.push('该工种的生产与消耗：' + production.join('；') + '。');
    return { title: `${increase ? '增加' : '减少'}${amount}名${name}`, description: increase
      ? `从收集员中最多调配${amount}人改做${name}；人数不足时只调配现有可用人数。`
      : `最多让${amount}名${name}回到收集员岗位；不会超过这个工种现有的人数。`, details };
  }
  const carried = numeric(context.native?.Path.outfit?.[key]) ?? 0;
  const stocked = numeric(context.native?.State.stores?.[key]);
  if (stocked !== undefined) details.push(`已装入：${carried}；库存：${stocked}。`);
  // Path.getFreeSpace repairs corrupt values in place; hover must never call it.
  return { title: `${increase ? '装入' : '卸下'}${amount}份${name}`, description: increase
    ? `向本次行囊最多装入${amount}份${name}；实际数量受现有库存与剩余承重限制。`
    : `从本次行囊最多卸下${amount}份${name}，放回出发前的库存分配；不会卸成负数。`,
  details: [...details, '这一步是出发前的装载分配；点击出发时才从营地库存扣除实际携带的物资。'] };
}

function modernHelp(target: HTMLElement, context: ButtonHelpContext): ButtonHelp | null {
  const id = target.id;
  const staticHelp: Record<string, ButtonHelp> = {
    'flight-skip': { title: '跳过', description: '跳过剩余的结束音乐，进入后续剧情与结算。' },
    'outro-restart': { title: '重燃炉火', description: '让故事从最初的炉火重新开始。点击后先确认；确认后开始新的一局，取消则留在当前尾声。' },
    'workspace-close': { title: '关闭当前面板', description: '关闭当前建设、分工或整备面板，返回它的入口；保留人手分配、物资与行囊配置。' },
    'workspace-task-fabricator': { title: '自动制造', description: '打开自动制造面板，利用高密度合金制作高级装备；部分配方需要先找到对应蓝图。' },
    'workspace-task-ship': { title: '运输艇整备', description: '打开运输艇面板，检查船体、升级引擎，并在准备完成后选择起飞。' },
    'restart-cancel': { title: '保留当前进度', description: '取消重新开始，关闭确认窗口并继续这一局。' },
    'restart-confirm': { title: '确认重新开始', description: '清除当前本局进度并重新载入游戏；若要保留这一局，先取消并导出存档。' },
    'field-open-workspace': { title: '打开操作台', description: '打开操作面板，查看已解锁的建设、分工、行囊和地图。' },
    'field-build': { title: '建设与制作', description: '展开建设区域，查看当前可建造的设施、可制作物品和真实材料费用。' },
    'field-workers': { title: '居民与分工', description: '打开居民分工，调配收集员与其他工种；各岗位的原料消耗和产出显示在对应行。' },
    'field-pack': { title: '背包与出发准备', description: '打开行囊，分配口粮、工具和武器；确认装载后再点击出发。' },
    'port-intel': { title: '城市情报', description: '查看居民提供的路线，可筛选已核验与未核验记录；情报不会直接揭开地图迷雾。' },
    'port-key': { title: '可选 Jev', description: '打开智脑 Key 设置，为主动交涉启用可选模型判断；不配置也能完整游玩。' },
    'key-apply': { title: '启用 Key', description: '保存 Key 到当前浏览器，用于之后主动发起的交涉。输入新 Key 后，点击启用才会替换。', details: ['模型调用会使用相应智脑账户额度，连接失败回到本地判断。'] },
    'key-clear': { title: '清除 Key', description: '删除浏览器保存的 Key 和输入草稿，后续交涉使用本地判断。' },
    'key-check': { title: '检测 Jev 连通', description: '优先检测输入框里的 Key，输入框为空时使用已启用的 Key。会发起一次模型调用，可能消耗账户额度。' },
    'resident-leave': { title: '结束交谈', description: '关闭居民对话，返回街区；尚未结算的交涉回应会被取消。' },
    'port-ascii': { title: '原色 ASCII', description: '切换字符化场景与像素场景，保留原图颜色。' },
    'port-motion': { title: '场景动态', description: '切换人物、炉火、星光与无人机扫描等视觉动画；关闭视觉动态不会暂停生产、炉火衰退或其他生存计时。', details: ['系统启用减少动态效果时，也会限制视觉动画。'] },
    'port-background': { title: '信号底色', description: '调整场景的背景保留程度，方便在字符轮廓与背景可读性之间选择。' },
  };
  if (staticHelp[id]) return { ...staticHelp[id], details: [...(staticHelp[id].details ?? [])] };
  if (target.closest('.terrain-controls')) return { title: clean(target.getAttribute('aria-label')) || '移动一步', description: '向该方向尝试移动一步；沿用城市探索的路线、战斗与补给规则。', details: ['移动可能消耗口粮和饮水，实际消耗按当前步数与角色能力结算。'] };
  if (target.matches('.production-resource > summary')) return { title: '查看生产来源', description: '展开或收起这项资源的产出与消耗来源。净变化统一按每10秒显示，各来源保留自己的生产周期。', details: ['这是当前分工的收支估算；原料不足时对应生产会暂停。'] };
  const action = target.getAttribute('data-resident-action');
  if (action === 'offer') return { title: '分出一份口粮', description: '提出分出1份食物，优先使用口粮，没有口粮时使用可用食物；对方接受后才实际扣除。', details: ['接受后会留下少量旧物并改善关系；回应不同，回报也可能不同。', '已接受过这份食物的居民不能反复领取赠食。'] };
  if (action === 'explain') return { title: '谈谈处境', description: '说明来意，不支付物资；对方愿意倾听时会增加信任，为之后交换路线创造条件。', details: ['同一位居民已经听过的说明不能反复用于增加关系。'] };
  if (action === 'scout') {
    const payment = target.getAttribute('data-resident-payment');
    const cost = payment === 'wood' ? `${ROUTE_COST.wood}份废木材` : `${ROUTE_COST.food}份食物`;
    const detail = payment ? `对方接受后才支付${cost}。` : `接受交换后支付${cost}，也可以提议用${ROUTE_COST.wood}份废木材交换。`;
    return { title: '打听城市线索', description: '城市图开放后，向愿意信任你的居民交换一条真实存在的未核实路线。', details: [detail, '线索可能精确也可能只是传闻；需要实际探索并平安返营核验，不会直接揭开迷雾。'] };
  }
  if (action === 'followup') return { title: '问问上次的约定', description: '赠食后累计游玩60秒，或平安核验了该居民提供的路线后，尝试领取对方预留的互助物资。', details: ['累计游玩时间只在页面可见且正在游玩时推进。', '对方接受后才提供少量物资；每位居民的这份后续互助只能结清一次。', '每个游戏日最多结算3份后续互助；具体是否可领取仍由当前关系与冷却决定。'] };
  if (target.tagName.toLowerCase() === 'summary') return target.closest('#native-workspace')
    ? { title: '完整操作台', description: context.ui?.workspaceOpen ? '尝试收起完整操作台；地图、战斗或其他必须显示的行动进行时会保持展开。' : '展开完整操作台，查看建设、分工、行囊与地图。' }
    : { title: labelOf(target) || '灾后记录', description: '展开或收起这一段记录，阅读世界背景与自己的幸存日记。' };
  if (target.closest('dialog') && (target.closest('form[method="dialog"]') || clean(target.getAttribute('aria-label')) === '关闭')) return { title: '返回街区', description: target.closest('#resident-dialog') ? '关闭这段交谈；尚未结算的回应会被取消。' : '关闭当前终端窗口，回到之前的街区界面。' };
  return null;
}

function eventHelp(target: HTMLElement, context: ButtonHelpContext, label: string): ButtonHelp | null {
  if (!target.closest('#event,.eventPanel')) return null;
  const native = context.native, current = native?.Events.activeEvent();
  const eventTitle = current?.title || clean(target.closest('.eventPanel')?.querySelector('.eventTitle')?.textContent) || '当前事件';
  const sceneName = native?.Events.activeScene;
  const choice = sceneName ? current?.scenes[sceneName]?.buttons?.[target.id] : undefined;
  const is = (source: string) => eventTitle === source || !!native && eventTitle === native.translate(source);
  if (is('The Master')) {
    const lesson = '每次接待只能学一项；学会后宗师离开。无需再次支付材料，本局永久生效，死亡不会丢失。';
    if (sceneName === 'start' && target.id === 'agree') return {
      title: '接待宗师并学习技能', description: '支付下方留宿费用后，选择一项永久战斗技能，分别侧重闪避、命中和近战伤害。',
      details: ['留宿费用只支付一次；选择不学并离开，也不会退还已付物资。'],
    };
    if (target.id === 'deny') return { title: '拒绝留宿', description: '不支付物资，结束本次宗师事件；不会获得技能。' };
    if (target.id === 'evasion') return {
      title: '避实就虚', description: '闪避能力：敌人普通攻击命中你的概率乘以0.8，例如80%降至64%。不会减少命中后的伤害。', details: [lesson],
    };
    if (target.id === 'precision') return {
      title: '精密', description: '命中能力：你的攻击命中率从80%提高到90%，更少打空；徒手、近战和远程攻击均适用。', details: [lesson],
    };
    if (target.id === 'force') return {
      title: '野蛮人', description: '近战强化：近战武器伤害提高50%，向下取整。例如骨枪2→3、铁剑4→6。',
      details: ['不强化徒手和枪械，也不增加生命或缩短冷却。', lesson],
    };
    if (target.id === 'nothing') return {
      title: '放弃本次学习', description: '结束事件，不学习技能；已付的留宿物资不会退还。',
    };
  }
  if (target.id === 'buyCompass') return { title: label || '购买手持导航仪', description: '获得后开放行囊与出发；最多拥有1个。' };
  if (is('Export / Import')) {
    if (target.id === 'export') return { title: '导出存档', description: '生成当前进度的存档代码，供复制备份或迁移到另一台电脑。' };
    if (target.id === 'import' || target.id === 'yes') return { title: '导入存档', description: '进入存档代码输入流程；最后确认导入时会用该代码替换当前进度。', details: ['建议先导出当前存档备份；输入无效代码可能导致进度丢失。'] };
    if (target.id === 'okay') return { title: '确认导入存档', description: '读取输入框中的存档代码，替换当前本局存档并重新载入游戏。', details: ['这是覆盖操作；先确认代码有效，并保留当前存档备份。'] };
    if (['cancel', 'no'].includes(target.id)) return { title: label || '取消导入', description: '返回或结束存档转移流程，保留当前游戏进度。' };
  }
  if (is('Restart?')) return target.id === 'yes'
    ? { title: '确认重新开始', description: '清除当前本局进度并重新载入；继承数据按原来的重开规则处理。', details: ['若要保留这一局，请先取消并导出存档。'] }
    : { title: '继续这一局', description: '取消重新开始，保留当前进度并返回游戏。' };
  if (is('Go Hyper?')) return target.id === 'yes'
    ? { title: '启用加速', description: '启用原生加速模式，缩短多数行动和生产的等待时间；可从菜单切回原速。' }
    : { title: '保持原速', description: '取消本次加速选择，继续使用当前时间设置。' };
  if (is('Ready to Leave?')) return target.id === 'fly'
    ? { title: '确认起飞', description: '离开当前地面避难所，进入运输艇飞行；准备好后再继续。' }
    : { title: '暂不起飞', description: '留在地面，继续准备运输艇与物资。' };
  if (choice?.nextScene === 'end') return { title: label || '结束事件', description: `以“${label || '离开'}”结束${eventTitle}，返回之前的场景。`, details: ['离开前检查可拾取物资，未装入行囊的物品不会自动带走。'] };
  return { title: label || '事件选择', description: `在“${eventTitle}”中选择“${label || target.id || '继续'}”，沿当前分支推进。`, details: ['若列有费用，物资足够时才会结算；后续以事件中的实际结果为准。'] };
}

const temperatureHelp = '正常速度下每30秒结算一次温度。火力比温度高时，每次升1档。';

function nativeHelp(target: HTMLElement, context: ButtonHelpContext, label: string): ButtonHelp | null {
  const native = context.native, id = target.id;
  // A nested drop-menu option belongs to its own action, not its enclosing loot button.
  if (id === 'no_drop') return { title: '取消丢弃', description: '收起丢弃选择，保留当前行囊物品。' };
  if (target.closest('#dropMenu') && id.startsWith('drop_')) return { title: label || '丢弃物资', description: '把这里标示的物资和数量从本次行囊丢掉，为新的拾取物腾出空间。' };
  const row = rowHelp(target, context);
  if (row) return row;
  if (id === 'lightButton' || id === 'field-fire' && !(Number(native?.State.game?.fire?.value) > 0 || context.ui?.actions.fire.label === '添柴')) return { title: '点燃炉子', description: '把熄灭的炉火点到3档。', details: ['开局使用炉旁备用柴。库存建立后，点火需要5份废木材。', temperatureHelp, '温暖有助于初来者恢复，建设与制作也需要足够温度。'] };
  if (id === 'stokeButton' || id === 'field-fire') {
    const initialFuel = !!native && usesStarterFuel(native);
    return { title: '给炉子添柴', description: initialFuel
      ? '当前使用炉旁备用柴，立即把火力提高1档，最多4档，并重置火力衰退的倒计时。'
      : '库存建立后消耗1份废木材，立即把火力提高1档，最多4档，并重置火力衰退的倒计时。',
    details: Number(native?.State.game?.fire?.value) >= 4
      ? [initialFuel ? '当前已达4档，使用炉旁备用柴重置火力衰退的倒计时。' : '当前已达4档：仍会消耗1份废木材，重置火力衰退的倒计时。', temperatureHelp]
      : [temperatureHelp] };
  }
  if (id === 'gatherButton' || id === 'field-gather') return { title: '搜集旧区物资', description: '手动到附近搜集废木材，收获立即进入营地库存；再次搜集需要等待按钮冷却。', details: ['已有手推车时，单次手动搜集量会提高。'] };
  if (id === 'trapsButton' || id === 'field-traps') return { title: '检查感应陷阱', description: '检查已布置陷阱的随机收获，物资进入营地库存；已有诱饵时会使用部分诱饵增加收获机会。' };
  if (id === 'embarkButton') return { title: '出发探索', description: '按当前行囊配置扣除营地库存，带着口粮、工具和武器进入城市地图。', details: ['行囊至少要有1份口粮才能出发；路上会消耗补给，平安返营才保留新发现和带回物资。', '全军覆没返回营地后，再次出发需冷却120秒；平安返营无需冷却。'] };
  if (id === 'reinforceButton') return { title: '加固船体', description: '按所列费用消耗合金，提高运输艇的船体强度，为最后的飞行做准备。' };
  if (id === 'engineButton') return { title: '升级引擎', description: '按所列费用消耗合金，提高运输艇引擎等级，改善飞行性能。' };
  if (id === 'liftoffButton') return { title: '起飞', description: '准备离开地面避难所并进入最终飞行；首次起飞会先询问你是否准备好了。' };
  if (id === 'wait-btn') return { title: '继续等待', description: '继续运输艇抵达目的地后的最后一段旅程，推进当前结局。' };
  if (id.startsWith('attack_')) return { title: label || '攻击敌人', description: '使用这项武器攻击当前敌人；命中、伤害和状态效果由战斗规则结算，所需弹药见费用。' };
  if (['eat', 'meds', 'hypo'].includes(id)) return { title: label || '恢复生命', description: `消耗本次行囊中的1份${id === 'eat' ? '口粮' : id === 'meds' ? '药品' : '急救针'}来恢复生命；不会超过当前最大生命值。` };
  if (id === 'shld') return { title: '动能护盾', description: '启用动能护盾状态，改变之后的受击效果；需要先拥有对应装备。' };
  if (id === 'use-stim') return { title: '强化状态', description: '使角色进入强化状态并立即承受一笔自伤，之后的攻击按强化状态规则结算。' };
  if (id === 'loot_takeEverything' || target.matches('.take-all-button')) return { title: label || '尽量带走物资', description: '按行囊剩余空间尽量拾取当前可带走的物资；若按钮文字包含离开，拾取后还会结束事件。' };
  if (id.startsWith('all_take_')) return { title: label || '尽量拾取这一项', description: '尽量把这一项剩余物资装入行囊；实际可装数量受剩余数量和承重限制。' };
  if (id.startsWith('take_')) return { title: label || '拾取物资', description: '尝试把这一项物资装入行囊；空间不足时可选择丢弃其他物品腾出位置。' };
  if (id.startsWith('location_') || target.classList.contains('headerButton')) return { title: label || '切换地点', description: `切换到“${label || '这个地点'}”操作区域，继续管理该处已经解锁的行动。` };
  if (id.startsWith('fabricate_') || target.hasAttribute('fabricateThing')) {
    const item = target.getAttribute('fabricateThing') || id.slice(10).replace(/-/g, ' ');
    return { title: label || native?.translate(item) || item, description: itemHelpDescriptions[item] || `使用自动制造机制作${label || item}；需要满足当前配方的材料与蓝图条件。` };
  }
  if (id.startsWith('build_') || target.hasAttribute('buildThing')) {
    const item = target.getAttribute('buildThing') || id.slice(6).replace(/-/g, ' ');
    if (target.closest('#buyBtns')) return { title: label || native?.translate(item) || item, description: itemHelpDescriptions[item] || `按所列物资费用换取${label || native?.translate(item) || item}，成功交易后进入营地库存。` };
    return { title: label || native?.translate(item) || item, description: itemHelpDescriptions[item] || (target.closest('#craftBtns') ? `按当前配方制作${label || item}，成功后进入营地库存。` : `消耗所列材料建设${label || item}，完成后用于街区发展与后续行动。`) };
  }
  if (target.classList.contains('endGameOption')) {
    if (/重|restart/i.test(label)) return { title: label || '重新开始', description: '重新开始一局，清除当前本局进度；继承数据按原来的结局与重开规则处理。' };
    if (/ios|android/i.test(label)) return { title: label, description: '打开对应平台的应用商店页面。' };
  }
  return eventHelp(target, context, label);
}

function recipeLimit(target: HTMLElement, context: ButtonHelpContext): string | undefined {
  const native = context.native;
  if (!native) return undefined;
  const item = target.getAttribute('buildThing') || target.getAttribute('fabricateThing');
  if (!item) return undefined;
  const owner = target.hasAttribute('fabricateThing') ? native.Fabricator : native.Room;
  const catalog = record(record(owner)?.[target.closest('#buyBtns') ? 'TradeGoods' : 'Craftables']);
  const recipe = record(catalog?.[item]);
  const maximum = numeric(recipe?.maximum);
  const current = numeric(recipe?.type === 'building' ? native.State.game?.buildings?.[item] : native.State.stores?.[item]) ?? 0;
  return maximum !== undefined && current >= maximum ? `已达到当前数量上限（${current}/${maximum}）。` : undefined;
}

/** Only explicit UI navigation and read-only display controls are known to be free. */
function hasNoMaterialCost(target: HTMLElement): boolean {
  return ['field-build', 'field-workers', 'field-pack', 'workspace-task-fabricator', 'workspace-task-ship',
    'workspace-close', 'terminal-system-toggle', 'flight-skip', 'outro-restart', 'port-intel', 'port-key', 'key-apply', 'key-clear',
    'key-check', 'resident-leave', 'port-ascii', 'port-motion', 'port-background', 'restart-cancel', 'gatherButton',
    'field-gather', 'no_drop'].includes(target.id)
    || target.matches('summary, .headerButton, .workerRow .upBtn, .workerRow .dnBtn, .workerRow .upManyBtn, .workerRow .dnManyBtn, .outfitRow .upBtn, .outfitRow .dnBtn, .outfitRow .upManyBtn, .outfitRow .dnManyBtn')
    || target.getAttribute('data-resident-action') === 'explain';
}

/** The resolver only observes DOM/state. It never normalizes saves or prepares an interaction. */
export function createButtonHelpResolver(readContext: () => ButtonHelpContext): ButtonHelpResolver {
  return (target, originalTitle): ButtonHelp | null => {
    if (target.closest('#terminal-system, #terminal-system-toggle, .menuBtn, .chapter-record, .resident-proposal-options > summary, #sound-dialog')) return null;
    if (target.closest('.terrain-controls[aria-label="地图缩放"]')) {
      const scale = clean(target.textContent).replace('×', '');
      return { title: scale === '1' ? '查看全图' : `放大 ${scale} 倍`, description: '' };
    }
    const context = readContext(), label = labelOf(target), real = resolvedNativeNode(target, context);
    if (target.matches('#workers .workerRow')) return rowHelp(target, context);
    const eventReasons = target.closest('.eventPanel') ? eventDisabledReasons(target, context) : undefined;
    if (target.hasAttribute('data-inventory-hint')) {
      const key = target.dataset.inventoryHint || '';
      return { title: target.dataset.inventoryLabel || key,
        description: target.dataset.inventoryDescription || itemHelpDescriptions[key] || '营地库存物资，可用于建设、制作、交换或出行整备。',
        details: [`${target.hasAttribute('data-building') ? '已建数量' : '当前库存'}：${target.dataset.inventoryQuantity || '0'}`] };
    }
    if ((target.id === 'buyCompass' || real.getAttribute('buildThing') === 'compass') && Number(context.native?.State.stores?.compass) >= 1) {
      return { title: eventReasons?.length ? '手持导航仪' : '已拥有手持导航仪', description: eventReasons?.length ? '手持导航仪用于开启城市探索。' : '已拥有1个，无需重复购买。', details: ['可通过“行囊与出发”准备装备并探索城市。'], ...(eventReasons ? { unavailableReasons: eventReasons } : {}) };
    }
    let help = modernHelp(target, context) ?? nativeHelp(target, context, label);
    if (!help) {
      if (!label && !target.id) return null;
      const section = clean(target.closest('[data-legend]')?.getAttribute('data-legend'));
      help = { title: label || target.id, description: section ? `在“${section}”区域选择“${label || target.id}”，继续处理这一项行动。` : `使用“${label || target.id}”处理当前场景中的这一项选择；具体消耗与后续见面板提示。` };
    }
    const details = [...(help.details ?? [])];
    const preservedTitle = clean(originalTitle ?? target.getAttribute('title'));
    const isFire = ['lightButton', 'stokeButton', 'field-fire'].includes(target.id);
    const initialFire = isFire && !!context.native && usesStarterFuel(context.native);
    const costs = initialFire ? [] : costsOf(real, context.native);
    const costRows = costs.map(cost => {
      const available = cost.key ? inventoryAmount(context, cost.key) : undefined;
      return { key: cost.key, label: cost.label, required: cost.amount, ...(available === undefined ? {} : {
        available, missing: Math.max(0, cost.amount - available),
      }) };
    });
    const costCaption = costs.map(cost => `${cost.label} ${cost.amount}`).join('；');
    const comparableCost = (value: string) => value.replace(/^费用\s*[:：]?\s*/, '').replace(/[\s/；;、，,:：]+/g, '').replace(/[。.]$/, '');
    if (preservedTitle && preservedTitle !== help.title && (!costCaption || comparableCost(preservedTitle) !== comparableCost(costCaption))) details.push('原提示：' + preservedTitle);
    if (costs.length) details.push('费用：' + costCaption + '。');
    const shortage = costRows.flatMap(cost => {
      return cost.missing !== undefined && cost.missing > 0 ? [`${cost.label}需要${cost.required}，现有${cost.available}，还缺${cost.missing}`] : [];
    });
    if (shortage.length) details.push('物资不足：' + shortage.join('；') + '。');
    if (!costs.length && (initialFire || hasNoMaterialCost(target))) details.push(initialFire ? '使用炉旁备用柴，无需营地物资。' : '无需消耗物资。');
    const rawRemaining = numeric(context.native?.State.cooldown?.[real.id]);
    const remaining = rawRemaining === undefined ? undefined : rawRemaining / (context.native?.Engine.options.doubleTime ? 2 : 1);
    const cooling = (remaining ?? 0) > 0 || meta(context, real, 'onCooldown') === true || target.dataset.cooling === 'true';
    if (cooling) details.push(remaining !== undefined && remaining > 0 ? `冷却中：约${(Math.ceil(remaining * 10) / 10).toFixed(1)}秒后可再次使用。` : '冷却中：等待按钮进度条结束后可再次使用。');
    const disabled = target.hasAttribute('disabled') || target.getAttribute('aria-disabled') === 'true' || real.classList.contains('disabled') || meta(context, real, 'disabled') === true;
    const reasonsBefore = details.length;
    const quick = target.id.startsWith('field-') ? target.id.slice(6) : '';
    if (['fire', 'gather', 'traps', 'pack'].includes(quick)) {
      const action = quick === 'fire' || quick === 'gather' || quick === 'traps' || quick === 'pack' ? context.ui?.actions[quick] : undefined;
      if (action?.disabled && action.state && !['冷却中', '物资不足', '当前行动中'].includes(action.state)) details.push('当前状态：' + action.state + '。');
    }
    if (disabled) {
      const limit = recipeLimit(real, context);
      if (limit) details.push(limit);
      if (target.id === 'embarkButton' && (numeric(context.native?.Path.outfit?.['cured meat']) ?? 0) <= 0) details.push('尚不能出发：先向行囊装入至少1份口粮。');
      if (target.id === 'liftoffButton' && context.native && (numeric(context.native.State.game?.spaceShip?.hull) ?? 0) <= 0) details.push('尚不能起飞：先加固船体。');
      if (target.hasAttribute('data-resident-action') && context.ui?.resident.busy) details.push('交涉正在处理，等本次回应结束后再选择。');
      if (target.id === 'workspace-close' && context.ui?.workspaceRequired) details.push('探索或飞行尚未结束，先完成当前行动或平安返营。');
      if (target.id === 'workspace-task-fabricator' && !context.native?.Fabricator.tab) details.push('自动制造尚未解锁，需要先在城市中找到并带回制造装置。');
      if (target.id === 'workspace-task-ship' && !context.native?.Ship.tab) details.push('运输艇整备尚未解锁，需要先在城市中找到并确认运输艇。');
      if (['field-fire', 'field-gather', 'field-traps', 'field-pack', 'field-build', 'field-workers'].includes(target.id)) {
        if (context.native?.Events.activeEvent()) details.push('当前事件尚未结束，先处理事件面板。');
        else if (context.native && (context.native.Engine.activeModule === context.native.World || context.native.Engine.activeModule === context.native.Space)) details.push('外出探索或飞行中，暂时不能使用营地行动。');
        else if (target.id === 'field-build' && !target.ownerDocument.querySelector('#buildBtns .button,#craftBtns .button,#buyBtns .button')) details.push('建设与制作尚未开放，继续发展避难处后再查看。');
        else if (target.id === 'field-workers' && !context.native?.Outside.tab) details.push('街区分工尚未开放，先让避难处发展并接纳幸存者。');
        else if (target.id === 'field-pack' && !context.native?.Path.tab) details.push('出发准备尚未解锁。' + explorationUnlock(context.native).detail);
      }
      if (!cooling && !shortage.length && details.length === reasonsBefore) details.push('当前暂不可用；可能仍需满足此行动的解锁、数量或场景条件。');
    }
    if (real.matches('[buildThing]') && !real.closest('#buyBtns') && numeric(context.native?.State.game?.temperature?.value) !== undefined && Number(context.native?.State.game?.temperature?.value) <= 1) details.push('温度仍在寒冷档或更低，先让屋内暖到温和档，才能建设与制作。');
    return { ...help, ...(eventReasons ? { unavailableReasons: eventReasons } : {}), ...(costRows.length ? { costs: costRows } : {}), details: [...new Set(details.map(clean).filter(Boolean))] };
  };
}
