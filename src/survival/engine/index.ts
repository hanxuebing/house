/// <reference types="jquery" preserve="true" />
/**
 * A Dark Room full native simulation, adapted for District 17.
 * MPL-2.0. Upstream: 1fada4620b6c66bd07bf15a3f1eb8223df8bc1d7.
 * Generated once from the pinned active sources; all gameplay executes as checked
 * TypeScript in this factory. The separate package isolates legacy null/arity
 * compatibility options from the strict Vue application. No DOM-ready side effect.
 */
import type { NativeLocation, NativeRuntime, NativeState, ButtonOptions, CombatDefeat, EventScene, EngineOptions, ProductionMaterialShortage, ResourceMap } from './types.js';
import { createTranslator } from './translation.js';
import { bundledChineseTemplate, message, renderItemHelpDescriptions } from './i18n/messages.js';
import { normalizeLocale, type LocaleInput } from './i18n/locale.js';
import { indoorProductionSpeed, isIndoorProduction, productionCycleSeconds } from './production-temperature.js';
import {readStatePath,writeStatePath,removeStatePath} from './state-path.js';
import { recordButtonResult } from './button-result.js';
import { readSavedGame, SAVE_STORAGE_KEY } from './startup.js';
import { addSouthRidgeLandmark, createSouthRidgeEvent, southRidgeEntry, SOUTH_RIDGE_GUARD, SOUTH_RIDGE_SITE, SOUTH_RIDGE_TILE } from './south-ridge-research.js';
import { blastPortrait, combatSpriteRows, enemyAppearance, wandererSprite, type CombatSprite } from './combat-portraits.js';
import { carriedItems, expeditionItemChanges } from './expedition-outcome.js';
import { formatFieldLogItems } from './field-log.js';
export type * from './types.js';
export { buttonResult, recordButtonResult } from './button-result.js';
export { term, formatTermReferences, landmarkName } from './terminology.js';
export { addSouthRidgeLandmark } from './south-ridge-research.js';
export { LANGUAGE_STORAGE_KEY, normalizeLocale, readLocale } from './i18n/locale.js';
export type { Locale } from './i18n/locale.js';
export { bundledChineseTemplate, itemHelpDescription, message, renderItemHelpDescriptions } from './i18n/messages.js';
export type { MessageId } from './i18n/messages.js';
export { indoorProductionSpeed, isIndoorProduction, productionCycleSeconds } from './production-temperature.js';
export { formatFieldLogItems } from './field-log.js';

export const CAMP_ARRIVAL_NOTICE = '__EMBER_ARRIVAL__';
export const COMBAT_INTRO_MS = 1500;

export type NativePlayerAction = 'save-import' | 'expedition-start' | 'liftoff' | 'flight-win';
export interface InitializeNativeOptions { jquery: JQueryStatic; window?: Window; document?: Document; eventHost?: HTMLElement; onEventEnd?: () => void; onCombatIntroChange?: () => void; onSaveExport?: () => void; onPlayerAction?: (action: NativePlayerAction) => void; locale?: LocaleInput; }
interface DispatchTopic { publish(value: unknown): void; subscribe(callback: (value: unknown) => void): void; unsubscribe(callback: (value: unknown) => void): void; }
interface SurvivalJQuery extends JQueryStatic { Dispatch(id: string): DispatchTopic; }
interface NativeButtonConstructor { new(options?:ButtonOptions):JQuery; (options?:ButtonOptions):JQuery; }
interface AudioWindow extends Window { AudioContext: typeof AudioContext; webkitAudioContext?: typeof AudioContext; ga?: (...args: string[])=>void; Storage?: typeof Storage; }
interface FabricationRecipe { name:string;type:string;buildMsg:string;cost:()=>ResourceMap;maximum?:number;quantity?:number;button?:JQuery;maxMsg?:string;blueprintRequired?:boolean; }

const LOW_HEALTH_PERCENT = 30;
const combatSlots = {
    wanderer: { home: { left: '25%', top: '43%' }, lunge: { left: '43%', top: '27%' }, shot: { left: '25%', top: '69%' } },
    enemy: { home: { left: '75%', top: '4%' }, lunge: { left: '57%', top: '20%' }, shot: { left: '75%', top: '30%' } },
};
const combatWeaponOrder = [
    'energy blade', 'steel sword', 'iron sword', 'bone spear', 'bayonet',
    'plasma rifle', 'laser rifle', 'rifle', 'disruptor',
];

const regenerativeSubjectAtlas = '/survival/assets/combat-v1/regenerative-subject.webp';
const regenerativeSubjectAsciiAtlas = '/survival/assets/combat-v1/regenerative-subject-ascii.webp';
const regenerativeSubjectDigitalThreshold = 25;
const regenerativeSubjectDefeatMs = 4000;

function setCombatSprite(label: JQuery, sprite: CombatSprite) {
    if (label.attr('data-sprite') === sprite) return;
    const row = combatSpriteRows.indexOf(sprite);
    label.attr('data-sprite', sprite)[0]?.style.setProperty('--combat-sprite-row', `${100 * row / (combatSpriteRows.length - 1)}%`);
}

export function initializeNativeCore(options: InitializeNativeOptions): NativeRuntime {
 const window = (options.window ?? globalThis.window) as AudioWindow;
 const document = options.document ?? window.document;
 const eventHost = options.eventHost;
 const location = window.location, navigator = window.navigator, localStorage = window.localStorage;
 const ga=window.ga, emptyObjectSentinel={}, Storage=window.Storage;
 const $ = options.jquery as SurvivalJQuery, jQuery = $;
 const previousDispatch=$.Dispatch;
 const previousMouseDown=document.onmousedown, previousSelectStart=document.onselectstart;
 const existingBodyNodes=new Set(document.body.children);
 let disposed=false;
 const requestedLocale = options.locale;
 const _ = createTranslator(requestedLocale);
 const itemHelp = renderItemHelpDescriptions(normalizeLocale(requestedLocale));
 const oldIE = false;
 const langs = undefined;
 let State: NativeState = {};
 const noProductionShortages: NativeRuntime['productionShortages'] = new Map();
 const productionShortages = new WeakMap<NativeState, Map<string, readonly ProductionMaterialShortage[]>>();

 function missingIncomeMaterials(cost: ResourceMap | undefined): ProductionMaterialShortage[] {
    const missing: ProductionMaterialShortage[] = [];
    for (const material in cost) {
        const amount = cost[material];
        const available = $SM.get('stores["' + material + '"]', true);
        if (available + amount < 0) missing.push({ material, required: -amount, available });
    }
    return missing;
 }

 function isStaffedJob(source: string): boolean {
    return Object.hasOwn(Outside._INCOME, source) && (State.game?.workers?.[source] ?? 0) > 0;
 }

 function refreshProductionShortages(): void {
    const shortages = productionShortages.get(State);
    if (!shortages) return;
    for (const source of shortages.keys()) {
        const cost = State.income?.[source]?.stores;
        const missing = isStaffedJob(source) ? missingIncomeMaterials(cost) : [];
        if (missing.length) shortages.set(source, missing);
        else shortages.delete(source);
    }
 }

 const timeouts = new Set<number>(), intervals = new Set<number>();
 const setTimeout = (handler: () => void, timeout?: number) => { if(disposed)return 0;let id=0; id=window.setTimeout(()=>{timeouts.delete(id);if(!disposed)handler();},timeout);timeouts.add(id);return id; };
 const setInterval = (handler: () => void, timeout?: number) => {if(disposed)return 0;const id=window.setInterval(()=>{if(!disposed)handler();},timeout);intervals.add(id);return id;};
 const clearTimeout = (id?: number) => {window.clearTimeout(id);timeouts.delete(id);};
 const clearInterval = (id?: number) => {window.clearInterval(id);intervals.delete(id);};
// ── Original MPL-2.0 source: lib/base64.js ──
/**
*
*  Base64 encode / decode
*  http://www.webtoolkit.info/
*
**/
var Base64 = {
    // private property
    _keyStr: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=",
    // public method for encoding
    encode: function (input?) {
        var output = "";
        var chr1, chr2, chr3, enc1, enc2, enc3, enc4;
        var i = 0;
        input = Base64._utf8_encode(input);
        while (i < input.length) {
            chr1 = input.charCodeAt(i++);
            chr2 = input.charCodeAt(i++);
            chr3 = input.charCodeAt(i++);
            enc1 = chr1 >> 2;
            enc2 = ((chr1 & 3) << 4) | (chr2 >> 4);
            enc3 = ((chr2 & 15) << 2) | (chr3 >> 6);
            enc4 = chr3 & 63;
            if (isNaN(chr2)) {
                enc3 = enc4 = 64;
            }
            else if (isNaN(chr3)) {
                enc4 = 64;
            }
            output = output +
                this._keyStr.charAt(enc1) + this._keyStr.charAt(enc2) +
                this._keyStr.charAt(enc3) + this._keyStr.charAt(enc4);
        }
        return output;
    },
    // public method for decoding
    decode: function (input?) {
        var output = "";
        var chr1, chr2, chr3;
        var enc1, enc2, enc3, enc4;
        var i = 0;
        input = input.replace(/[^A-Za-z0-9\+\/\=]/g, "");
        while (i < input.length) {
            enc1 = this._keyStr.indexOf(input.charAt(i++));
            enc2 = this._keyStr.indexOf(input.charAt(i++));
            enc3 = this._keyStr.indexOf(input.charAt(i++));
            enc4 = this._keyStr.indexOf(input.charAt(i++));
            chr1 = (enc1 << 2) | (enc2 >> 4);
            chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
            chr3 = ((enc3 & 3) << 6) | enc4;
            output = output + String.fromCharCode(chr1);
            if (enc3 != 64) {
                output = output + String.fromCharCode(chr2);
            }
            if (enc4 != 64) {
                output = output + String.fromCharCode(chr3);
            }
        }
        output = Base64._utf8_decode(output);
        return output;
    },
    // private method for UTF-8 encoding
    _utf8_encode: function (string?) {
        string = string.replace(/\r\n/g, "\n");
        var utftext = "";
        for (var n = 0; n < string.length; n++) {
            var c = string.charCodeAt(n);
            if (c < 128) {
                utftext += String.fromCharCode(c);
            }
            else if ((c > 127) && (c < 2048)) {
                utftext += String.fromCharCode((c >> 6) | 192);
                utftext += String.fromCharCode((c & 63) | 128);
            }
            else {
                utftext += String.fromCharCode((c >> 12) | 224);
                utftext += String.fromCharCode(((c >> 6) & 63) | 128);
                utftext += String.fromCharCode((c & 63) | 128);
            }
        }
        return utftext;
    },
    // private method for UTF-8 decoding
    _utf8_decode: function (utftext?) {
        var string = "";
        var i = 0;
        var c = 0, c2 = 0, c3 = 0;
        while (i < utftext.length) {
            c = utftext.charCodeAt(i);
            if (c < 128) {
                string += String.fromCharCode(c);
                i++;
            }
            else if ((c > 191) && (c < 224)) {
                c2 = utftext.charCodeAt(i + 1);
                string += String.fromCharCode(((c & 31) << 6) | (c2 & 63));
                i += 2;
            }
            else {
                c2 = utftext.charCodeAt(i + 1);
                c3 = utftext.charCodeAt(i + 2);
                string += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63));
                i += 3;
            }
        }
        return string;
    }
};

function isSaveRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isImportableSave(value: unknown): boolean {
    if (!isSaveRecord(value)) return false;
    const { version, game, features, room, outside, world, ship } = value;
    if (version !== undefined && (typeof version !== 'number' || !Number.isFinite(version) || version < 1)) return false;
    const records = ['features', 'stores', 'character', 'income', 'timers', 'game', 'playStats',
        'previous', 'outfit', 'config', 'wait', 'cooldown', 'room', 'outside', 'world', 'ship'];
    if (records.some(key => value[key] !== undefined && !isSaveRecord(value[key]))) return false;
    const locations = isSaveRecord(features) ? features.location : undefined;
    if (locations !== undefined && !isSaveRecord(locations)) return false;

    // Earlier saves kept location progress at the root. Leave migration to loadGame.
    const legacy = (version === undefined || version === 1 || version === 1.1 || version === 1.2)
        && [room, outside, world, ship].some(branch => isSaveRecord(branch) && Object.keys(branch).length > 0);
    if (!legacy && !(isSaveRecord(game) && isSaveRecord(locations) && locations.room === true)) return false;
    if (isSaveRecord(game)) {
        for (const meter of [game.fire, game.temperature]) {
            if (meter === undefined) continue;
            if (!isSaveRecord(meter) || (meter.value !== undefined
                && !(typeof meter.value === 'number' && Number.isInteger(meter.value) && meter.value >= 0 && meter.value <= 4))) return false;
        }
    }

    const exploredWorld = legacy ? world : isSaveRecord(game) ? game.world : undefined;
    if (exploredWorld === undefined) return !isSaveRecord(locations) || locations.world === undefined;
    if (!isSaveRecord(exploredWorld)) return false;
    const { map, mask } = exploredWorld;
    const size = World.RADIUS * 2 + 1;
    return Array.isArray(map) && map.length === size
        && map.every(column => Array.isArray(column) && column.length === size
            && column.every(tile => typeof tile === 'string' && tile.length > 0))
        && map.some(column => column.some(tile => tile.startsWith(World.TILE.SHIP)))
        && Array.isArray(mask) && mask.length === size
        && mask.every(column => Array.isArray(column) && column.length <= size
            && column.every(cell => cell === null || typeof cell === 'boolean'));
}
// ── Original MPL-2.0 source: script/Button.js ──
var Button = {
    Button: function (options?: ButtonOptions) {
        if (typeof options.cooldown == 'number') {
            this.data_cooldown = options.cooldown;
        }
        this.data_remaining = 0;
        if (typeof options.click == 'function') {
            this.data_handler = options.click;
        }
        var el = $('<div>')
            .attr('id', typeof (options.id) != 'undefined' ? options.id : "BTN_" + Engine.getGuid())
            .addClass('button')
            .text(typeof (options.text) != 'undefined' ? options.text : "button")
            .on('click', function (event, activation?: Event) {
            const btn = $(this);
            const click = event.originalEvent ?? activation;
            if (btn.hasClass('disabled')) {
                recordButtonResult(click, false);
                return;
            }
            Button.cooldown(btn);
            recordButtonResult(click, btn.data("handler")(btn));
        })
            .data("handler", typeof options.click == 'function' ? options.click : function () { Engine.log("click"); })
            .data("remaining", 0)
            .data("cooldown", typeof options.cooldown == 'number' ? options.cooldown : 0)
            .data('boosted', options.boosted ?? (() => false));
        el.append($("<div>").addClass('cooldown'));
        // waiting for expiry of residual cooldown detected in state
        Button.cooldown(el, 'state');
        if (options.cost) {
            var ttPos = options.ttPos ? options.ttPos : "bottom right";
            var costTooltip = $('<div>').addClass('tooltip ' + ttPos);
            for (var k in options.cost) {
                $("<div>").addClass('row_key').attr('data-resource-key', k).text(_(k)).appendTo(costTooltip);
                $("<div>").addClass('row_val').text(options.cost[k]).appendTo(costTooltip);
            }
            if (costTooltip.children().length > 0) {
                costTooltip.appendTo(el);
            }
        }
        if (options.width) {
            el.css('width', options.width);
        }
        if (options.purchase) {
            $('<span>').addClass('purchase-feedback').attr('role', 'status').appendTo(el);
        }
        return el;
    } as unknown as NativeButtonConstructor,
    showActionShortage: function (btn: JQuery) {
        const event = document.createEvent('Event');
        event.initEvent('survival:action-shortage', true, false);
        btn[0]?.dispatchEvent(event);
    },
    showPurchaseFeedback: function (btn: JQuery, result: 'success' | 'shortage') {
        const status = btn.children('.purchase-feedback');
        if (result === 'shortage') {
            clearTimeout(status.data('clearTimer'));
            status.empty().removeData('clearTimer');
            Button.showActionShortage(btn);
            return;
        }
        if (!status.length) return;
        clearTimeout(status.data('clearTimer'));
        status.empty().append($('<span>')
            .addClass('purchase-result')
            .attr('data-result', result)
            .text(_('ui.action.purchase.success')));
        status.data('clearTimer', setTimeout(() => status.empty().removeData('clearTimer'), 1400));
    },
    saveCooldown: true,
    setDisabled: function (btn?, disabled?) {
        if (btn) {
            if (!disabled && !btn.data('onCooldown')) {
                btn.removeClass('disabled');
            }
            else if (disabled) {
                btn.addClass('disabled');
            }
            btn.data('disabled', disabled);
        }
    },
    isDisabled: function (btn?) {
        if (btn) {
            return btn.data('disabled') === true;
        }
        return false;
    },
    cooldown: function (btn?, option?) {
        var cd = btn.data("cooldown");
        if (btn.data('boosted')()) {
            cd /= 2;
        }
        var id = 'cooldown.' + btn.attr('id');
        if (cd > 0) {
            if (typeof option == 'number') {
                cd = option;
            }
            // param "start" takes value from cooldown time if not specified
            var start, left;
            switch (option) {
                // a switch will allow for several uses of cooldown function
                case 'state':
                    if (!$SM.get(id)) {
                        return;
                    }
                    var remaining = Number($SM.get(id));
                    if (!Number.isFinite(remaining) || remaining <= 0) {
                        Button.clearCooldown(btn);
                        $SM.remove(id);
                        return;
                    }
                    start = Math.min(remaining, cd);
                    left = (start / cd).toFixed(4);
                    break;
                default:
                    start = cd;
                    left = 1;
            }
            Button.clearCooldown(btn);
            if (Button.saveCooldown) {
                $SM.set(id, start);
                // residual value is measured in seconds
                // saves program performance
                btn.data('countdown', Engine.setInterval(function () {
                    $SM.set(id, $SM.get(id, true) - 0.5, true);
                }, 500));
            }
            var time = start;
            if (Engine.options.doubleTime) {
                time /= 2;
            }
            // An expired/very short animation (or disabled jQuery effects) may
            // finish synchronously. Set the lock before its completion callback.
            btn.addClass('disabled');
            btn.data('onCooldown', true);
            $('div.cooldown', btn).width(left * 100 + "%").animate({ width: '0%' }, time * 1000, 'linear', function () {
                Button.clearCooldown(btn, true);
            });
        }
    },
    clearCooldown: function (btn?, cooldownEnded?) {
        var ended = cooldownEnded || false;
        if (!ended) {
            $('div.cooldown', btn).stop(true, true);
        }
        btn.data('onCooldown', false);
        if (btn.data('countdown')) {
            window.clearInterval(btn.data('countdown'));
            $SM.remove('cooldown.' + btn.attr('id'));
            btn.removeData('countdown');
        }
        if (!btn.data('disabled')) {
            btn.removeClass('disabled');
        }
    }
};
// ── Original MPL-2.0 source: script/audioLibrary.js ──
/**
 * Module that defines all audio files
 */
var AudioLibrary = {
    BUILD_TRAP: undefined,
    BUILD_CART: undefined,
    BUILD_HUT: undefined,
    BUILD_LODGE: undefined,
    BUILD_TRADING_POST: undefined,
    BUILD_TANNERY: undefined,
    BUILD_SMOKEHOUSE: undefined,
    BUILD_WORKSHOP: undefined,
    BUILD_STEELWORKS: undefined,
    BUILD_ARMOURY: undefined,
    CRAFT_TORCH: undefined,
    CRAFT_WATERSKIN: undefined,
    CRAFT_CASK: undefined,
    CRAFT_WATER_TANK: undefined,
    CRAFT_BONE_SPEAR: undefined,
    CRAFT_RUCKSACK: undefined,
    CRAFT_WAGON: undefined,
    CRAFT_CONVOY: undefined,
    CRAFT_LEATHER_ARMOUR: undefined,
    CRAFT_IRON_ARMOUR: undefined,
    CRAFT_STEEL_ARMOUR: undefined,
    CRAFT_IRON_SWORD: undefined,
    CRAFT_STEEL_SWORD: undefined,
    CRAFT_RIFLE: undefined,
    BUY_SCALES: undefined,
    BUY_TEETH: undefined,
    BUY_IRON: undefined,
    BUY_COAL: undefined,
    BUY_STEEL: undefined,
    BUY_MEDICINE: undefined,
    BUY_BULLETS: undefined,
    BUY_ENERGY_CELL: undefined,
    BUY_BOLAS: undefined,
    BUY_GRENADES: undefined,
    BUY_BAYONET: undefined,
    BUY_ALIEN_ALLOY: undefined,
    BUY_COMPASS: undefined,
    MUSIC_DUSTY_PATH: 'audio/dusty-path.flac',
    MUSIC_SILENT_FOREST: 'audio/silent-forest.flac',
    MUSIC_LONELY_HUT: 'audio/lonely-hut.flac',
    MUSIC_TINY_VILLAGE: 'audio/tiny-village.flac',
    MUSIC_MODEST_VILLAGE: 'audio/modest-village.flac',
    MUSIC_LARGE_VILLAGE: 'audio/large-village.flac',
    MUSIC_RAUCOUS_VILLAGE: 'audio/raucous-village.flac',
    MUSIC_FIRE_DEAD: 'audio/fire-dead.flac',
    MUSIC_FIRE_SMOLDERING: 'audio/fire-smoldering.flac',
    MUSIC_FIRE_FLICKERING: 'audio/fire-flickering.flac',
    MUSIC_FIRE_BURNING: 'audio/fire-burning.flac',
    MUSIC_FIRE_ROARING: 'audio/fire-roaring.flac',
    MUSIC_WORLD: 'audio/world.flac',
    MUSIC_SPACE: 'audio/space.flac',
    MUSIC_ENDING: 'audio/ending.flac',
    MUSIC_SHIP: 'audio/ship.flac',
    EVENT_NOMAD: 'audio/event-nomad.flac',
    EVENT_NOISES_OUTSIDE: 'audio/event-noises-outside.flac',
    EVENT_NOISES_INSIDE: 'audio/event-noises-inside.flac',
    EVENT_BEGGAR: 'audio/event-beggar.flac',
    EVENT_SHADY_BUILDER: 'audio/event-shady-builder.flac',
    EVENT_MYSTERIOUS_WANDERER: 'audio/event-mysterious-wanderer.flac',
    EVENT_SCOUT: 'audio/event-scout.flac',
    EVENT_WANDERING_MASTER: 'audio/event-wandering-master.flac',
    EVENT_SICK_MAN: 'audio/event-sick-man.flac',
    EVENT_RUINED_TRAP: 'audio/event-ruined-trap.flac',
    EVENT_HUT_FIRE: 'audio/event-hut-fire.flac',
    EVENT_SICKNESS: 'audio/event-sickness.flac',
    EVENT_PLAGUE: 'audio/event-plague.flac',
    EVENT_BEAST_ATTACK: 'audio/event-beast-attack.flac',
    EVENT_SOLDIER_ATTACK: 'audio/event-soldier-attack.flac',
    EVENT_THIEF: 'audio/event-thief.flac',
    LANDMARK_FRIENDLY_OUTPOST: 'audio/landmark-friendly-outpost.flac',
    LANDMARK_SWAMP: 'audio/landmark-swamp.flac',
    LANDMARK_CAVE: 'audio/landmark-cave.flac',
    LANDMARK_TOWN: 'audio/landmark-town.flac',
    LANDMARK_CITY: 'audio/landmark-city.flac',
    LANDMARK_HOUSE: 'audio/landmark-house.flac',
    LANDMARK_BATTLEFIELD: 'audio/landmark-battlefield.flac',
    LANDMARK_BOREHOLE: 'audio/landmark-borehole.flac',
    LANDMARK_CRASHED_SHIP: 'audio/landmark-crashed-ship.flac',
    LANDMARK_SULPHUR_MINE: 'audio/landmark-sulphurmine.flac',
    LANDMARK_COAL_MINE: 'audio/landmark-coalmine.flac',
    LANDMARK_IRON_MINE: 'audio/landmark-ironmine.flac',
    LANDMARK_DESTROYED_VILLAGE: 'audio/landmark-destroyed-village.flac',
    ENCOUNTER_TIER_1: 'audio/encounter-tier-1.flac',
    ENCOUNTER_TIER_2: 'audio/encounter-tier-2.flac',
    ENCOUNTER_TIER_3: 'audio/encounter-tier-3.flac',
    LIGHT_FIRE: 'audio/light-fire.flac',
    STOKE_FIRE: 'audio/stoke-fire.flac',
    BUILD: 'audio/build.flac',
    CRAFT: 'audio/craft.flac',
    BUY: 'audio/buy.flac',
    GATHER_WOOD: 'audio/gather-wood.flac',
    CHECK_TRAPS: 'audio/check-traps.flac',
    EMBARK: 'audio/embark.flac',
    FOOTSTEPS_1: 'audio/footsteps-1.flac',
    FOOTSTEPS_2: 'audio/footsteps-2.flac',
    FOOTSTEPS_3: 'audio/footsteps-3.flac',
    FOOTSTEPS_4: 'audio/footsteps-4.flac',
    FOOTSTEPS_5: 'audio/footsteps-5.flac',
    FOOTSTEPS_6: 'audio/footsteps-6.flac',
    EAT_MEAT: 'audio/eat-meat.flac',
    USE_MEDS: 'audio/use-meds.flac',
    WEAPON_UNARMED_1: 'audio/weapon-unarmed-1.flac',
    WEAPON_UNARMED_2: 'audio/weapon-unarmed-2.flac',
    WEAPON_UNARMED_3: 'audio/weapon-unarmed-3.flac',
    WEAPON_MELEE_1: 'audio/weapon-melee-1.flac',
    WEAPON_MELEE_2: 'audio/weapon-melee-2.flac',
    WEAPON_MELEE_3: 'audio/weapon-melee-3.flac',
    WEAPON_RANGED_1: 'audio/weapon-ranged-1.flac',
    WEAPON_RANGED_2: 'audio/weapon-ranged-2.flac',
    WEAPON_RANGED_3: 'audio/weapon-ranged-3.flac',
    DEATH: 'audio/death.flac',
    REINFORCE_HULL: 'audio/reinforce-hull.flac',
    UPGRADE_ENGINE: 'audio/upgrade-engine.flac',
    LIFT_OFF: 'audio/lift-off.flac',
    ASTEROID_HIT_1: 'audio/asteroid-hit-1.flac',
    ASTEROID_HIT_2: 'audio/asteroid-hit-2.flac',
    ASTEROID_HIT_3: 'audio/asteroid-hit-3.flac',
    ASTEROID_HIT_4: 'audio/asteroid-hit-4.flac',
    ASTEROID_HIT_5: 'audio/asteroid-hit-5.flac',
    ASTEROID_HIT_6: 'audio/asteroid-hit-6.flac',
    ASTEROID_HIT_7: 'audio/asteroid-hit-7.flac',
    ASTEROID_HIT_8: 'audio/asteroid-hit-8.flac',
    CRASH: 'audio/crash.flac'
};
// ── Original MPL-2.0 source: script/audio.js ──
/**
 * Module that takes care of audio playback
 */
var AudioEngine = {
    FADE_TIME: 1,
    AUDIO_BUFFER_CACHE: {},
    _audioContext: null,
    _master: null,
    _currentBackgroundMusic: null,
    _currentEventAudio: null,
    _currentSoundEffectAudio: null,
    _initialized: false,
    init: function () {
        AudioEngine._initAudioContext();
        // AudioEngine._preloadAudio(); // removed to save bandwidth
        AudioEngine._initialized = true;
    },
    _preloadAudio: function () {
        // start loading music and events early
        // ** could be used later if we specify a better set of
        // audio files to preload -- i.e. we probably don't need to load
        // the later villages or events audio, and esp. not the ending
        for (var key in AudioLibrary) {
            if (key.toString().indexOf('MUSIC_') > -1 ||
                key.toString().indexOf('EVENT_') > -1) {
                AudioEngine.loadAudioFile(AudioLibrary[key]);
            }
        }
    },
    _initAudioContext: function () {
        AudioEngine._audioContext = new (window.AudioContext || window.webkitAudioContext);
        AudioEngine._createMasterChannel();
    },
    _createMasterChannel: function () {
        // create master
        AudioEngine._master = AudioEngine._audioContext.createGain();
        AudioEngine._master.gain.setValueAtTime(1.0, AudioEngine._audioContext.currentTime);
        AudioEngine._master.connect(AudioEngine._audioContext.destination);
    },
    _getMissingAudioBuffer: function () {
        // plays beeping sound to indicate missing audio
        var buffer = AudioEngine._audioContext.createBuffer(1, AudioEngine._audioContext.sampleRate, AudioEngine._audioContext.sampleRate);
        // Fill the buffer
        var bufferData = buffer.getChannelData(0);
        for (var i = 0; i < buffer.length / 2; i++) {
            bufferData[i] = Math.sin(i * 0.05) / 4; // max .25 gain value
        }
        return buffer;
    },
    _playSound: function (buffer?) {
        if (AudioEngine._currentSoundEffectAudio &&
            AudioEngine._currentSoundEffectAudio.source.buffer == buffer) {
            return;
        }
        var source = AudioEngine._audioContext.createBufferSource();
        source.buffer = buffer;
        source.onended = function (event?) {
            // dereference current sound effect when finished
            if (AudioEngine._currentSoundEffectAudio &&
                AudioEngine._currentSoundEffectAudio.source.buffer == buffer) {
                AudioEngine._currentSoundEffectAudio = null;
            }
        };
        source.connect(AudioEngine._master);
        source.start();
        AudioEngine._currentSoundEffectAudio = {
            source: source
        };
    },
    _playBackgroundMusic: function (buffer?) {
        var source = AudioEngine._audioContext.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        var envelope = AudioEngine._audioContext.createGain();
        envelope.gain.setValueAtTime(0.0, AudioEngine._audioContext.currentTime);
        var fadeTime = AudioEngine._audioContext.currentTime + AudioEngine.FADE_TIME;
        // fade out current background music
        if (AudioEngine._currentBackgroundMusic &&
            AudioEngine._currentBackgroundMusic.source &&
            AudioEngine._currentBackgroundMusic.source.playbackState !== 0) {
            var currentBackgroundGainValue = AudioEngine._currentBackgroundMusic.envelope.gain.value;
            AudioEngine._currentBackgroundMusic.envelope.gain.cancelScheduledValues(AudioEngine._audioContext.currentTime);
            AudioEngine._currentBackgroundMusic.envelope.gain.setValueAtTime(currentBackgroundGainValue, AudioEngine._audioContext.currentTime);
            AudioEngine._currentBackgroundMusic.envelope.gain.linearRampToValueAtTime(0.0, fadeTime);
            AudioEngine._currentBackgroundMusic.source.stop(fadeTime + 0.3); // make sure fade has completed
        }
        // fade in new backgorund music
        source.connect(envelope);
        envelope.connect(AudioEngine._master);
        source.start();
        envelope.gain.linearRampToValueAtTime(1.0, fadeTime);
        // update current background music
        AudioEngine._currentBackgroundMusic = {
            source: source,
            envelope: envelope
        };
    },
    _playEventMusic: function (buffer?) {
        var source = AudioEngine._audioContext.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        var envelope = AudioEngine._audioContext.createGain();
        envelope.gain.setValueAtTime(0.0, AudioEngine._audioContext.currentTime);
        var fadeTime = AudioEngine._audioContext.currentTime + AudioEngine.FADE_TIME * 2;
        // turn down current background music
        if (AudioEngine._currentBackgroundMusic != null) {
            var currentBackgroundGainValue = AudioEngine._currentBackgroundMusic.envelope.gain.value;
            AudioEngine._currentBackgroundMusic.envelope.gain.cancelScheduledValues(AudioEngine._audioContext.currentTime);
            AudioEngine._currentBackgroundMusic.envelope.gain.setValueAtTime(currentBackgroundGainValue, AudioEngine._audioContext.currentTime);
            AudioEngine._currentBackgroundMusic.envelope.gain.linearRampToValueAtTime(0.2, fadeTime);
        }
        // fade in event music
        source.connect(envelope);
        envelope.connect(AudioEngine._master);
        source.start();
        envelope.gain.linearRampToValueAtTime(1.0, fadeTime);
        // update reference
        AudioEngine._currentEventAudio = {
            source: source,
            envelope: envelope
        };
    },
    _stopEventMusic: function () {
        var fadeTime = AudioEngine._audioContext.currentTime + AudioEngine.FADE_TIME * 2;
        // fade out event music and stop
        if (AudioEngine._currentEventAudio &&
            AudioEngine._currentEventAudio.source &&
            AudioEngine._currentEventAudio.source.buffer) {
            var currentEventGainValue = AudioEngine._currentEventAudio.envelope.gain.value;
            AudioEngine._currentEventAudio.envelope.gain.cancelScheduledValues(AudioEngine._audioContext.currentTime);
            AudioEngine._currentEventAudio.envelope.gain.setValueAtTime(currentEventGainValue, AudioEngine._audioContext.currentTime);
            AudioEngine._currentEventAudio.envelope.gain.linearRampToValueAtTime(0.0, fadeTime);
            AudioEngine._currentEventAudio.source.stop(fadeTime + 1); // make sure fade has completed
            AudioEngine._currentEventAudio = null;
        }
        // turn up background music
        if (AudioEngine._currentBackgroundMusic) {
            var currentBackgroundGainValue = AudioEngine._currentBackgroundMusic.envelope.gain.value;
            AudioEngine._currentBackgroundMusic.envelope.gain.cancelScheduledValues(AudioEngine._audioContext.currentTime);
            AudioEngine._currentBackgroundMusic.envelope.gain.setValueAtTime(currentBackgroundGainValue, AudioEngine._audioContext.currentTime);
            AudioEngine._currentBackgroundMusic.envelope.gain.linearRampToValueAtTime(1.0, fadeTime);
        }
    },
    isAudioContextRunning: function () {
        return AudioEngine._audioContext.state !== 'suspended';
    },
    tryResumingAudioContext: function () {
        if (AudioEngine._audioContext.state === 'suspended') {
            AudioEngine._audioContext.resume();
        }
    },
    playBackgroundMusic: function (src?) {
        if (!AudioEngine._initialized) {
            return;
        }
        AudioEngine.loadAudioFile(src)
            .then(function (buffer?) {
            AudioEngine._playBackgroundMusic(buffer);
        });
    },
    playEventMusic: function (src?) {
        if (!AudioEngine._initialized) {
            return;
        }
        AudioEngine.loadAudioFile(src)
            .then(function (buffer?) {
            AudioEngine._playEventMusic(buffer);
        });
    },
    stopEventMusic: function () {
        if (!AudioEngine._initialized) {
            return;
        }
        AudioEngine._stopEventMusic();
    },
    playSound: function (src?) {
        if (!AudioEngine._initialized) {
            return;
        }
        AudioEngine.loadAudioFile(src)
            .then(function (buffer?) {
            AudioEngine._playSound(buffer);
        });
    },
    loadAudioFile: function (src?) {
        if (src.indexOf('http') === -1) {
            var path = window.location.protocol + '//' + window.location.hostname + (window.location.port ? (':' + window.location.port) : '') + window.location.pathname;
            if (path.endsWith('index.html')) {
                path = path.slice(0, -10);
            }
            src = path + src;
        }
        if (AudioEngine.AUDIO_BUFFER_CACHE[src]) {
            return new Promise(function (resolve?, reject?) {
                resolve(AudioEngine.AUDIO_BUFFER_CACHE[src]);
            });
        }
        else {
            var request = new Request(src);
            return fetch(request).then(function (response?) {
                return response.arrayBuffer();
            }).then(function (buffer?) {
                if (buffer.byteLength === 0) {
                    console.error('cannot load audio from ' + src);
                    return AudioEngine._getMissingAudioBuffer();
                }
                var decodeAudioDataPromise = AudioEngine._audioContext.decodeAudioData(buffer, function (decodedData?) {
                    AudioEngine.AUDIO_BUFFER_CACHE[src] = decodedData;
                    return AudioEngine.AUDIO_BUFFER_CACHE[src];
                });
                // Safari WebAudio does not return a promise based API for
                // decodeAudioData, so we need to fake it if we want to play
                // audio immediately on first fetch
                if (decodeAudioDataPromise) {
                    return decodeAudioDataPromise;
                }
                else {
                    return new Promise(function (resolve?, reject?) {
                        var fakePromiseId = setInterval(function () {
                            if (AudioEngine.AUDIO_BUFFER_CACHE[src]) {
                                resolve(AudioEngine.AUDIO_BUFFER_CACHE[src]);
                                clearInterval(fakePromiseId);
                            }
                        }, 20);
                    });
                }
            });
        }
    },
    setBackgroundMusicVolume: function (volume?, s?) {
        if (AudioEngine._master == null)
            return; // master may not be ready yet
        if (volume === undefined) {
            volume = 1.0;
        }
        if (s === undefined) {
            s = 1.0;
        }
        // cancel any current schedules and then ramp
        var currentBackgroundGainValue = AudioEngine._currentBackgroundMusic.envelope.gain.value;
        AudioEngine._currentBackgroundMusic.envelope.gain.cancelScheduledValues(AudioEngine._audioContext.currentTime);
        AudioEngine._currentBackgroundMusic.envelope.gain.setValueAtTime(currentBackgroundGainValue, AudioEngine._audioContext.currentTime);
        AudioEngine._currentBackgroundMusic.envelope.gain.linearRampToValueAtTime(volume, AudioEngine._audioContext.currentTime + s);
    },
    setMasterVolume: function (volume?, s?) {
        if (AudioEngine._master == null)
            return; // master may not be ready yet
        if (volume === undefined) {
            volume = 1.0;
        }
        if (s === undefined) {
            s = 1.0;
        }
        // cancel any current schedules and then ramp
        var currentGainValue = AudioEngine._master.gain.value;
        AudioEngine._master.gain.cancelScheduledValues(AudioEngine._audioContext.currentTime);
        AudioEngine._master.gain.setValueAtTime(currentGainValue, AudioEngine._audioContext.currentTime);
        AudioEngine._master.gain.linearRampToValueAtTime(volume, AudioEngine._audioContext.currentTime + s);
    }
};
// ── Original MPL-2.0 source: script/engine.js ──
var Engine = {
    Dropbox: undefined,
    _saveTimer: undefined,
    _lastNotify: undefined,
    keyPressed: undefined,
    pressed: undefined,
    _incomeTimeout: undefined,
    _debug: undefined,
    SITE_URL: encodeURIComponent("http://adarkroom.doublespeakgames.com"),
    VERSION: 1.3,
    MAX_STORE: 99999999999999,
    SAVE_DISPLAY: 30 * 1000,
    GAME_OVER: false,
    //object event types
    topics: {},
    Perks: {
        'boxer': {
            name: _('boxer'),
            desc: _('perk.boxer.description'),
            /// TRANSLATORS : means with more force.
            notify: _('perk.boxer.learned')
        },
        'martial artist': {
            name: _('martial artist'),
            desc: _('perk.martialArtist.description'),
            notify: _('perk.martialArtist.learned')
        },
        'unarmed master': {
            /// TRANSLATORS : master of unarmed combat
            name: _('unarmed master'),
            desc: _('perk.unarmedMaster.description'),
            notify: _('perk.unarmedMaster.learned')
        },
        'barbarian': {
            name: _('barbarian'),
            desc: _('melee weapons deal more damage'),
            notify: _('perk.barbarian.learned')
        },
        'slow metabolism': {
            name: _('slow metabolism'),
            desc: _('perk.metabolism.description'),
            notify: _('perk.metabolism.learned')
        },
        'desert rat': {
            name: _('desert rat'),
            desc: _('perk.desertRat.description'),
            notify: _('perk.desertRat.learned')
        },
        'evasive': {
            name: _('evasive'),
            desc: _('dodge attacks more effectively'),
            notify: _('perk.evasive.learned')
        },
        'precise': {
            name: _('precise'),
            desc: _('land blows more often'),
            notify: _('perk.precise.learned')
        },
        'scout': {
            name: _('scout'),
            desc: _('perk.scout.description'),
            notify: _('perk.scout.learned')
        },
        'stealthy': {
            name: _('stealthy'),
            desc: _('perk.stealthy.description'),
            notify: _('perk.stealthy.learned')
        },
        'gastronome': {
            name: _('gastronome'),
            desc: _('perk.gastronome.description'),
            notify: _('perk.gastronome.learned')
        }
    },
    options: {
        state: null,
        debug: false,
        log: false,
        dropbox: false,
        doubleTime: false
    } as EngineOptions,
    init: function (options?) {
        this.options = $.extend(this.options, options);
        this._debug = this.options.debug;
        this._log = this.options.log;
        // Check for HTML5 support
        if (!Engine.browserValid()) {
            window.location.href = 'browserWarning.html';
        }
        // Check for mobile
        if (Engine.isMobile()) {
            window.location.href = 'mobileWarning.html';
        }
        Engine.disableSelection();
        if (this.options.state != null) {
            State = this.options.state;
        }
        else {
            Engine.loadGame(this.options.newGame);
        }
        // start loading music and events early
        for (var key in AudioLibrary) {
            if (key.toString().indexOf('MUSIC_') > -1 ||
                key.toString().indexOf('EVENT_') > -1) {
                AudioEngine.loadAudioFile(AudioLibrary[key]);
            }
        }
        $('<div>').attr('id', 'locationSlider').appendTo('#main');
        var menu = $('<div>')
            .addClass('menu')
            .appendTo('body');
        if (typeof langs != 'undefined') {
            var customSelect = $('<span>')
                .addClass('customSelect')
                .addClass('menuBtn')
                .appendTo(menu);
            var selectOptions = $('<span>')
                .addClass('customSelectOptions')
                .appendTo(customSelect);
            var optionsList = $('<ul>')
                .appendTo(selectOptions);
            $('<li>')
                .text("language.")
                .appendTo(optionsList);
            $.each(langs, function (name?, display?) {
                $('<li>')
                    .text(display)
                    .attr('data-language', String(name))
                    .on("click", function () { Engine.switchLanguage(this); })
                    .appendTo(optionsList);
            });
        }
        $('<span>')
            .addClass('volume menuBtn')
            .text(_("ui.native.menu.soundOn"))
            .click(() => Engine.toggleVolume())
            .appendTo(menu);
        $('<span>')
            .addClass('appStore menuBtn')
            .text(_("ui.native.menu.getApp"))
            .click(Engine.getApp)
            .appendTo(menu);
        $('<span>')
            .addClass('lightsOff menuBtn')
            .text(_("ui.native.menu.darkDisplay"))
            .click(() => {
                Engine.turnLightsOff();
                Engine.saveGame();
            })
            .appendTo(menu);
        $('<span>')
            .addClass('hyper menuBtn')
            .text(_("ui.native.menu.speedUp"))
            .click(Engine.confirmHyperMode)
            .appendTo(menu);
        $('<span>')
            .addClass('menuBtn')
            .text(_("ui.native.menu.restart"))
            .click(Engine.confirmDelete)
            .appendTo(menu);
        $('<span>')
            .addClass('menuBtn')
            .attr('data-menu-action', 'share')
            .text(_("ui.native.menu.share"))
            .click(Engine.share)
            .appendTo(menu);
        $('<span>')
            .addClass('menuBtn')
            .text(_("ui.native.menu.save"))
            .click(Engine.exportImport)
            .appendTo(menu);
        if (this.options.dropbox && Engine.Dropbox) {
            this.dropbox = Engine.Dropbox.init();
            $('<span>')
                .addClass('menuBtn')
                .text(_("ui.native.menu.dropbox"))
                .click(Engine.Dropbox.startDropbox)
                .appendTo(menu);
        }
        // Register keypress handlers
        $('body').off('keydown').keydown(Engine.keyDown);
        $('body').off('keyup').keyup(Engine.keyUp);
        // Register swipe handlers
        const swipeElement = $('#outerSlider');
        swipeElement.on('swipeleft', Engine.swipeLeft);
        swipeElement.on('swiperight', Engine.swipeRight);
        swipeElement.on('swipeup', Engine.swipeUp);
        swipeElement.on('swipedown', Engine.swipeDown);
        // subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(Engine.handleStateUpdates);
        $SM.init();
        AudioEngine.init();
        Notifications.init();
        Events.init();
        Room.init();
        if (typeof $SM.get('stores.wood') != 'undefined') {
            Outside.init();
        }
        if ($SM.get('stores.compass', true) > 0) {
            Path.init();
        }
        if ($SM.get('features.location.fabricator')) {
            Fabricator.init();
        }
        if ($SM.get('features.location.spaceShip')) {
            Ship.init();
        }
        if ($SM.get('config.lightsOff', true)) {
            Engine.turnLightsOff();
        }
        if ($SM.get('config.hyperMode', true)) {
            Engine.triggerHyperMode();
        }
        Engine.toggleVolume(Boolean($SM.get('config.soundOn')));
        if (!AudioEngine.isAudioContextRunning()) {
            document.addEventListener('click', Engine.resumeAudioContext, true);
        }
        if (!requestedLocale) Engine.saveLanguage();
        Engine.travelTo(Room);
        // Ember port: audio assets are not bundled; no sound solicitation.
    },
    resumeAudioContext: function () {
        AudioEngine.tryResumingAudioContext();
        // turn on music!
        AudioEngine.setMasterVolume($SM.get('config.soundOn') ? 1.0 : 0.0, 0);
        document.removeEventListener('click', Engine.resumeAudioContext);
    },
    browserValid: function () {
        return (location.search.indexOf('ignorebrowser=true') >= 0 || (typeof Storage != 'undefined' && !oldIE));
    },
    isMobile: function () {
        return (location.search.indexOf('ignorebrowser=true') < 0 && /Android|webOS|iPhone|iPad|iPod|BlackBerry/i.test(navigator.userAgent));
    },
    saveGame: function () {
        if (typeof Storage != 'undefined' && localStorage) {
            if (Engine._saveTimer != null) {
                clearTimeout(Engine._saveTimer);
            }
            const snapshot = JSON.stringify(State);
            if (localStorage.getItem(SAVE_STORAGE_KEY) === snapshot) return;
            localStorage.setItem(SAVE_STORAGE_KEY, snapshot);
            if (typeof Engine._lastNotify == 'undefined' || Date.now() - Engine._lastNotify > Engine.SAVE_DISPLAY) {
                $('#saveNotify').css('opacity', 1).animate({ opacity: 0 }, 1000, 'linear');
                Engine._lastNotify = Date.now();
            }
        }
    },
    loadGame: function (newGame = false) {
        const savedState = readSavedGame(window);
        if (savedState && !newGame) {
            try {
                State = savedState;
                $SM.updateOldState();
                Engine.log("loaded save!");
                return;
            } catch { /* A damaged save may fail to migrate. */ }
        }
        if (savedState && newGame) {
            State = savedState;
            Engine.resetProgress();
        } else {
            State = {};
        }
        $SM.set('version', Engine.VERSION);
        Engine.event('progress', 'new game');
    },
    exportImport: function () {
        let copying = false;
        let copyStatusTimer: number | undefined;
        Events.startEvent({
            title: _('Export / Import'),
            scenes: {
                start: {
                    text: [
                        _('export or import save data, for backing up'),
                        _('or migrating computers')
                    ],
                    buttons: {
                        'export': {
                            text: _('export'),
                            nextScene: { 1: 'inputExport' }
                        },
                        'import': {
                            text: _('import'),
                            nextScene: { 1: 'confirm' }
                        },
                        'cancel': {
                            text: _('cancel'),
                            nextScene: 'end'
                        }
                    }
                },
                'inputExport': {
                    text: [_('save this.')],
                    textarea: Engine.export64(),
                    onLoad: function () {
                        Engine.event('progress', 'export');
                        options.onSaveExport?.();
                    },
                    readonly: true,
                    buttons: {
                        'copy-save-code': {
                            text: _('ui.dialog.save.copyAll'),
                            onClick: async () => {
                                if (copying) return;
                                const panel: JQuery = Events.eventPanel();
                                const field = panel.find<HTMLTextAreaElement>('textarea')[0];
                                if (!field) return;
                                let status = panel.find('#export-save-status');
                                if (!status.length) {
                                    status = $('<span id="export-save-status" role="status">').insertAfter(field);
                                }
                                clearTimeout(copyStatusTimer);
                                status.empty();
                                copying = true;
                                let copied = false;
                                try {
                                    if (navigator.clipboard) {
                                        await navigator.clipboard.writeText(field.value);
                                        copied = true;
                                    }
                                } catch { /* Leave the full code selected when clipboard access is denied. */ }
                                finally { copying = false; }
                                if (!field.isConnected) return;
                                if (!copied) {
                                    field.focus();
                                    field.select();
                                }
                                status.text(_(copied ? 'ui.dialog.save.copied' : 'ui.dialog.save.copyFailed'));
                                if (copied) copyStatusTimer = setTimeout(() => status.empty(), 2500);
                            }
                        },
                        'done': {
                            text: _('got it'),
                            nextScene: 'end',
                            onChoose: () => {
                                clearTimeout(copyStatusTimer);
                                Engine.disableSelection();
                            }
                        }
                    }
                },
                'confirm': {
                    text: [
                        _('are you sure?'),
                        _('importing a valid save replaces your current progress.'),
                        _('this is irreversible.')
                    ],
                    buttons: {
                        'yes': {
                            text: _('yes'),
                            nextScene: { 1: 'inputImport' },
                            onChoose: Engine.enableSelection
                        },
                        'no': {
                            text: _('no'),
                            nextScene: { 1: 'start' }
                        }
                    }
                },
                'inputImport': {
                    text: [_('put the save code here.')],
                    textarea: '',
                    buttons: {
                        'okay': {
                            text: _('import'),
                            nextScene: 'end',
                            onChoose: function (input) {
                                let message = _('invalid save code. check the full code and try again.');
                                try {
                                    if (Engine.import64(input)) return;
                                }
                                catch {
                                    message = _('could not write the imported save. try again.');
                                }
                                const panel = Events.eventPanel();
                                const field = panel.find('textarea');
                                let error = panel.find('#import-save-error');
                                if (!error.length) {
                                    error = $('<div id="import-save-error" role="alert">').insertBefore(field);
                                }
                                error.text(message);
                                field.attr('aria-describedby', 'import-save-error').focus();
                                return false;
                            }
                        },
                        'cancel': {
                            text: _('cancel'),
                            nextScene: 'end',
                            onChoose: Engine.disableSelection
                        }
                    }
                }
            }
        });
    },
    generateExport64: function () {
        var string64 = Base64.encode(localStorage[SAVE_STORAGE_KEY]);
        string64 = string64.replace(/\s/g, '');
        string64 = string64.replace(/\./g, '');
        string64 = string64.replace(/\n/g, '');
        return string64;
    },
    export64: function () {
        Engine.saveGame();
        Engine.enableSelection();
        return Engine.generateExport64();
    },
    import64: function (string64?: string | null): boolean {
        const code = string64?.replace(/[\s.]/g, '') ?? '';
        if (code.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(code)) return false;
        const decodedSave = Base64.decode(code);
        let save: unknown;
        try { save = JSON.parse(decodedSave); }
        catch { return false; }
        if (!isImportableSave(save)) return false;
        Engine.event('progress', 'import');
        localStorage.setItem(SAVE_STORAGE_KEY, decodedSave);
        options.onPlayerAction?.('save-import');
        Engine.disableSelection();
        location.reload();
        return true;
    },
    event: function (cat?, act?) {
        if (typeof ga === 'function') {
            ga('send', 'event', cat, act);
        }
    },
    confirmDelete: function () {
        Events.startEvent({
            title: _('Restart?'),
            scenes: {
                start: {
                    text: [_('restart the game?')],
                    buttons: {
                        'yes': {
                            text: _('yes'),
                            nextScene: 'end',
                            onChoose: Engine.deleteSave
                        },
                        'no': {
                            text: _('no'),
                            nextScene: 'end'
                        }
                    }
                }
            }
        });
    },
    resetProgress: function () {
        var prestige = Prestige.get();
        State = {};
        Prestige.set(prestige);
    },
    deleteSave: function (noReload?) {
        if (typeof Storage != 'undefined' && localStorage) {
            localStorage.removeItem(SAVE_STORAGE_KEY);
            Engine.resetProgress();
        }
        if (!noReload) {
            location.reload();
        }
    },
    getApp: function () {
        Events.startEvent({
            title: _("ui.native.menu.appTitle"),
            scenes: {
                start: {
                    text: [_("ui.native.menu.appPrompt")],
                    buttons: {
                        'ios': {
                            text: _("ui.native.menu.ios"),
                            nextScene: 'end',
                            onChoose: function () {
                                window.open('https://itunes.apple.com/app/apple-store/id736683061?pt=2073437&ct=adrproper&mt=8');
                            }
                        },
                        'android': {
                            text: _("ui.native.menu.android"),
                            nextScene: 'end',
                            onChoose: function () {
                                window.open('https://play.google.com/store/apps/details?id=com.yourcompany.adarkroom');
                            }
                        },
                        'close': {
                            text: _("ui.common.close"),
                            nextScene: 'end'
                        }
                    }
                }
            }
        });
    },
    share: function () {
        Events.startEvent({
            title: _("ui.native.menu.shareTitle"),
            scenes: {
                start: {
                    text: [_("ui.native.menu.sharePrompt")],
                    buttons: {
                        'facebook': {
                            text: _("ui.native.menu.facebook"),
                            nextScene: 'end',
                            onChoose: function () {
                                window.open('https://www.facebook.com/sharer/sharer.php?u=' + Engine.SITE_URL, 'sharer', 'width=626,height=436,location=no,menubar=no,resizable=no,scrollbars=no,status=no,toolbar=no');
                            }
                        },
                        'google': {
                            text: _("ui.native.menu.googlePlus"),
                            nextScene: 'end',
                            onChoose: function () {
                                window.open('https://plus.google.com/share?url=' + Engine.SITE_URL, 'sharer', 'width=480,height=436,location=no,menubar=no,resizable=no,scrollbars=no,status=no,toolbar=no');
                            }
                        },
                        'twitter': {
                            text: _("ui.native.menu.twitter"),
                            nextScene: 'end',
                            onChoose: function () {
                                window.open('https://twitter.com/intent/tweet?text=A%20Dark%20Room&url=' + Engine.SITE_URL, 'sharer', 'width=660,height=260,location=no,menubar=no,resizable=no,scrollbars=yes,status=no,toolbar=no');
                            }
                        },
                        'reddit': {
                            text: _("ui.native.menu.reddit"),
                            nextScene: 'end',
                            onChoose: function () {
                                window.open('http://www.reddit.com/submit?url=' + Engine.SITE_URL, 'sharer', 'width=960,height=700,location=no,menubar=no,resizable=no,scrollbars=yes,status=no,toolbar=no');
                            }
                        },
                        'close': {
                            text: _("ui.common.close"),
                            nextScene: 'end'
                        }
                    }
                }
            }
        }, {
            width: '400px'
        });
    },
    findStylesheet: function (title?) {
        for (var i = 0; i < document.styleSheets.length; i++) {
            var sheet = document.styleSheets[i];
            if (sheet.title == title) {
                return sheet;
            }
        }
        return null;
    },
    isLightsOff: function () {
        var darkCss = Engine.findStylesheet('darkenLights');
        if (darkCss != null && !darkCss.disabled) {
            return true;
        }
        return false;
    },
    turnLightsOff: function () {
        var darkCss = Engine.findStylesheet('darkenLights');
        if (darkCss == null) {
            $('head').append('<link rel="stylesheet" href="css/dark.css" type="text/css" title="darkenLights" />');
            $('.lightsOff').text(_("ui.native.menu.lightDisplay"));
            $SM.set('config.lightsOff', true, true);
        }
        else if (darkCss.disabled) {
            darkCss.disabled = false;
            $('.lightsOff').text(_("ui.native.menu.lightDisplay"));
            $SM.set('config.lightsOff', true, true);
        }
        else {
            $("#darkenLights").attr("disabled", "disabled");
            darkCss.disabled = true;
            $('.lightsOff').text(_("ui.native.menu.darkDisplay"));
            $SM.set('config.lightsOff', false, true);
        }
    },
    confirmHyperMode: function () {
        if (!Engine.options.doubleTime) {
            Events.startEvent({
                title: _("ui.native.hyper.title"),
                scenes: {
                    start: {
                        text: [_("ui.native.hyper.prompt")],
                        buttons: {
                            'yes': {
                                text: _('yes'),
                                nextScene: 'end',
                                onChoose: Engine.triggerHyperMode
                            },
                            'no': {
                                text: _('no'),
                                nextScene: 'end'
                            }
                        }
                    }
                }
            });
        }
        else {
            Engine.triggerHyperMode();
        }
    },
    triggerHyperMode: function () {
        Engine.options.doubleTime = !Engine.options.doubleTime;
        if (Engine.options.doubleTime)
            $('.hyper').text(_("ui.native.hyper.normalSpeed"));
        else
            $('.hyper').text(_("ui.native.menu.speedUp"));
        $SM.set('config.hyperMode', Engine.options.doubleTime, false);
    },
    // Gets a guid
    getGuid: function () {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c?) {
            var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    },
    activeModule: null,
    travelTo: function (module?) {
        if (Engine.activeModule == module) {
            return;
        }
        var currentIndex = Engine.activeModule ? $('.location').index(Engine.activeModule.panel) : 1;
        $('div.headerButton').removeClass('selected');
        module.tab.addClass('selected');
        var slider = $('#locationSlider');
        var stores = $('#storesContainer');
        var panelIndex = $('.location').index(module.panel);
        var diff = Math.abs(panelIndex - currentIndex);
        slider.animate({ left: -(panelIndex * 700) + 'px' }, 300 * diff);
        if ($SM.get('stores.wood') !== undefined) {
            // FIXME Why does this work if there's an animation queue...?
            stores.animate({ right: -(panelIndex * 700) + 'px' }, 300 * diff);
        }
        if (Engine.activeModule == Room || Engine.activeModule == Path || Engine.activeModule == Fabricator) {
            // Don't fade out the weapons if we're switching to a module
            // where we're going to keep showing them anyway.
            if (module != Room && module != Path && module != Fabricator) {
                $('div#weapons').animate({ opacity: 0 }, 300);
            }
        }
        if (module == Room || module == Path || module == Fabricator) {
            $('div#weapons').animate({ opacity: 1 }, 300);
        }
        Engine.activeModule = module;
        module.onArrival(diff);
        Notifications.printQueue(module);
    },
    /* Move the stores panel beneath top_container (or to top: 0px if top_container
     * either hasn't been filled in or is null) using transition_diff to sync with
     * the animation in Engine.travelTo().
     */
    moveStoresView: function (top_container?, transition_diff?) {
        var stores = $('#storesContainer');
        // If we don't have a storesContainer yet, leave.
        if (typeof (stores) === 'undefined')
            return;
        if (typeof (transition_diff) === 'undefined')
            transition_diff = 1;
        if (top_container === null) {
            stores.animate({ top: '0px' }, { queue: false, duration: 300 * transition_diff });
        }
        else if (!top_container.length) {
            stores.animate({ top: '0px' }, { queue: false, duration: 300 * transition_diff });
        }
        else {
            stores.animate({
                top: top_container.height() + 26 + 'px'
            }, {
                queue: false,
                duration: 300 * transition_diff
            });
        }
    },
    log: function (msg?) {
        if (this._log) {
            console.log(msg);
        }
    },
    updateSlider: function () {
        var slider = $('#locationSlider');
        slider.width((slider.children().length * 700) + 'px');
    },
    updateOuterSlider: function () {
        var slider = $('#outerSlider');
        slider.width((slider.children().length * 700) + 'px');
    },
    getIncomeMsg: function (num?, delay?) {
        return _("ui.native.production.rate", (num > 0 ? "+" : "") + num, delay);
        //return (num > 0 ? "+" : "") + num + " per " + delay + "s";
    },
    keyLock: false,
    tabNavigation: true,
    restoreNavigation: false,
    keyDown: function (e?) {
        e = e || window.event;
        if (!Engine.keyPressed && !Engine.keyLock) {
            Engine.pressed = true;
            if (Engine.activeModule.keyDown) {
                Engine.activeModule.keyDown(e);
            }
        }
        return jQuery.inArray(e.keycode, [37, 38, 39, 40]) < 0;
    },
    keyUp: function (e?) {
        Engine.pressed = false;
        if (Engine.activeModule.keyUp) {
            Engine.activeModule.keyUp(e);
        }
        else {
            switch (e.which) {
                case 38: // Up
                case 87:
                    Engine.log('up');
                    break;
                case 40: // Down
                case 83:
                    Engine.log('down');
                    break;
                case 37: // Left
                case 65:
                    if (Engine.tabNavigation) {
                        if (Engine.activeModule == Ship && Fabricator.tab) {
                            Engine.travelTo(Fabricator);
                        }
                        else if ((Engine.activeModule == Ship || Engine.activeModule == Fabricator) && Path.tab) {
                            Engine.travelTo(Path);
                        }
                        else if (Engine.activeModule == Path && Outside.tab) {
                            Engine.travelTo(Outside);
                        }
                        else if (Engine.activeModule == Outside && Room.tab) {
                            Engine.travelTo(Room);
                        }
                    }
                    Engine.log('left');
                    break;
                case 39: // Right
                case 68:
                    if (Engine.tabNavigation) {
                        if (Engine.activeModule == Room && Outside.tab) {
                            Engine.travelTo(Outside);
                        }
                        else if (Engine.activeModule == Outside && Path.tab) {
                            Engine.travelTo(Path);
                        }
                        else if (Engine.activeModule == Path && Fabricator.tab) {
                            Engine.travelTo(Fabricator);
                        }
                        else if ((Engine.activeModule == Path || Engine.activeModule == Fabricator) && Ship.tab) {
                            Engine.travelTo(Ship);
                        }
                    }
                    Engine.log('right');
                    break;
            }
        }
        if (Engine.restoreNavigation) {
            Engine.tabNavigation = true;
            Engine.restoreNavigation = false;
        }
        return false;
    },
    swipeLeft: function (e?) {
        if (Engine.activeModule.swipeLeft) {
            Engine.activeModule.swipeLeft(e);
        }
    },
    swipeRight: function (e?) {
        if (Engine.activeModule.swipeRight) {
            Engine.activeModule.swipeRight(e);
        }
    },
    swipeUp: function (e?) {
        if (Engine.activeModule.swipeUp) {
            Engine.activeModule.swipeUp(e);
        }
    },
    swipeDown: function (e?) {
        if (Engine.activeModule.swipeDown) {
            Engine.activeModule.swipeDown(e);
        }
    },
    disableSelection: function () {
        document.onselectstart = eventNullifier; // this is for IE
        document.onmousedown = eventNullifier; // this is for the rest
    },
    enableSelection: function () {
        document.onselectstart = eventPassthrough;
        document.onmousedown = eventPassthrough;
    },
    autoSelect: function (selector?) {
        $(selector).focus().select();
    },
    handleStateUpdates: function (e?) {
    },
    switchLanguage: function (dom?) {
        var lang = $(dom).data("language");
        if (document.location.href.search(/[\?\&]lang=[a-z_]+/) != -1) {
            document.location.href = document.location.href.replace(/([\?\&]lang=)([a-z_]+)/gi, "$1" + lang);
        }
        else {
            document.location.href = document.location.href + ((document.location.href.search(/\?/) != -1) ? "&" : "?") + "lang=" + lang;
        }
    },
    saveLanguage: function () {
        var lang = decodeURIComponent((new RegExp('[?|&]lang=' + '([^&;]+?)(&|#|;|$)').exec(location.search) || [, ""])[1].replace(/\+/g, '%20')) || null;
        if (lang && typeof Storage != 'undefined' && localStorage) {
            localStorage['district17-survival-language'] = lang;
        }
    },
    toggleVolume: function (enabled? /* optional */) {
        if (enabled == null) {
            enabled = !$SM.get('config.soundOn');
        }
        if (!enabled) {
            $('.volume').text(_("ui.native.menu.soundOn"));
            $SM.set('config.soundOn', false);
            AudioEngine.setMasterVolume(0.0);
        }
        else {
            $('.volume').text(_("ui.native.menu.soundOff"));
            $SM.set('config.soundOn', true);
            AudioEngine.setMasterVolume(1.0);
        }
    },
    setInterval: function (callback?, interval?, skipDouble?) {
        if (Engine.options.doubleTime && !skipDouble) {
            Engine.log('Double time, cutting interval in half');
            interval /= 2;
        }
        return setInterval(callback, interval);
    },
    setTimeout: function (callback?, timeout?, skipDouble?) {
        if (Engine.options.doubleTime && !skipDouble) {
            Engine.log('Double time, cutting timeout in half');
            timeout /= 2;
        }
        return setTimeout(callback, timeout);
    }
};
function eventNullifier(e?) {
    const target = e?.target;
    const element = target?.nodeType === 1 ? target : target?.parentElement;
    // Preserve native text focus, caret placement and selection inside editors.
    // Game controls keep their existing drag/selection prevention.
    return $(target).hasClass('menuBtn') || !!element?.closest('input, textarea, select') || element?.isContentEditable === true;
}
function eventPassthrough(e?) {
    return true;
}
function notifyAboutSound() {
    if ($SM.get('playStats.audioAlertShown')) {
        return;
    }
    // Tell new users that there's sound now!
    $SM.set('playStats.audioAlertShown', true);
    Events.startEvent({
        title: _("ui.native.menu.soundTitle"),
        scenes: {
            start: {
                text: [
                    _("ui.native.menu.soundNotice"),
                    _("ui.native.menu.soundPrompt")
                ],
                buttons: {
                    'yes': {
                        text: _("ui.native.menu.enableAudio"),
                        nextScene: 'end',
                        onChoose: () => Engine.toggleVolume(true)
                    },
                    'no': {
                        text: _("ui.native.menu.disableAudio"),
                        nextScene: 'end',
                        onChoose: () => Engine.toggleVolume(false)
                    }
                }
            }
        }
    });
}
function inView(dir?, elem?) {
    // Compare display coordinates after the terminal's uniform CSS scale.
    var scBounds = $('#main')[0].getBoundingClientRect();
    var elBounds = elem[0].getBoundingClientRect();
    var scTop = scBounds.top, scBot = scBounds.bottom;
    var elTop = elBounds.top, elBot = elBounds.bottom;
    if (dir == 'up') {
        // STOP MOVING IF BOTTOM OF ELEMENT IS VISIBLE IN SCREEN
        return (elBot < scBot);
    }
    else if (dir == 'down') {
        return (elTop > scTop);
    }
    else {
        return ((elBot <= scBot) && (elTop >= scTop));
    }
}
function setYPosition(elem?, y?) {
    var elTop = parseInt(elem.css('top'), 10);
    elem.css('top', `${y}px`);
}
//create jQuery Callbacks() to handle object events
$.Dispatch = function (id?) {
    var callbacks, topic = id && Engine.topics[id];
    if (!topic) {
        callbacks = jQuery.Callbacks();
        topic = {
            publish: callbacks.fire,
            subscribe: callbacks.add,
            unsubscribe: callbacks.remove
        };
        if (id) {
            Engine.topics[id] = topic;
        }
    }
    return topic;
};
// ── Original MPL-2.0 source: script/state_manager.js ──
/*
 * Module for handling States
 *
 * All states should be get and set through the StateManager ($SM).
 *
 * The manager is intended to handle all needed checks and error catching.
 * This includes creating the parents of layered/deep states so undefined states
 * do not need to be tested for and created beforehand.
 *
 * When a state is changed, an update event is sent out containing the name of the state
 * changed or in the case of multiple changes (.setM, .addM) the parent class changed.
 * Event: type: 'stateUpdate', stateName: <path of state or parent state>
 *
 * Original file created by: Michael Galusha
 */
var StateManager = {
    MAX_STORE: 99999999999999,
    options: {},
    init: function (options?) {
        this.options = $.extend(this.options, options);
        //create categories
        var cats = [
            'features', // big features like buildings, location availability, unlocks, etc
            'stores', // little stuff, items, weapons, etc
            'character', // this is for player's character stats such as perks
            'income',
            'timers',
            'game', // mostly location related: fire temp, workers, population, world map, etc
            'playStats', // anything play related: play time, loads, etc
            'previous', // prestige, score, trophies (in future), achievements (again, not yet), etc
            'outfit', // used to temporarily store the items to be taken on the path
            'config',
            'wait', // mysterious wanderers are coming back
            'cooldown' // residual values for cooldown buttons
        ];
        for (var which in cats) {
            if (!$SM.get(cats[which]))
                $SM.set(cats[which], {});
        }
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe($SM.handleStateUpdates);
    },
    //create all parents and then set state
    createState: function (stateName?, value?) {
        writeStatePath(State, stateName, value);
        return State;
    },
    //set single state
    //if noEvent is true, the update event won't trigger, useful for setting multiple states first
    set: function (stateName?, value?, noEvent?) {
        var fullPath = $SM.buildPath(stateName);
        //make sure the value isn't over the engine maximum
        if (typeof value == 'number' && value > $SM.MAX_STORE)
            value = $SM.MAX_STORE;
        try {
            writeStatePath(State, stateName, value);
        }
        catch (e) {
            //parent doesn't exist, so make parent
            $SM.createState(stateName, value);
        }
        //stores values can not be negative
        if (stateName.indexOf('stores') === 0 && $SM.get(stateName, true) < 0) {
            writeStatePath(State, stateName, 0);
            Engine.log('WARNING: state:' + stateName + ' can not be a negative value. Set to 0 instead.');
        }
        if (!noEvent) {
            Engine.saveGame();
            $SM.fireUpdate(stateName);
        }
    },
    //sets a list of states
    setM: function (parentName?, list?, noEvent?) {
        $SM.buildPath(parentName);
        //make sure the state exists to avoid errors,
        if ($SM.get(parentName) === undefined)
            $SM.set(parentName, {}, true);
        for (var k in list) {
            $SM.set(parentName + '["' + k + '"]', list[k], true);
        }
        if (!noEvent) {
            Engine.saveGame();
            $SM.fireUpdate(parentName);
        }
    },
    //shortcut for altering number values, return 1 if state wasn't a number
    add: function (stateName?, value?, noEvent?) {
        var err = 0;
        //0 if undefined, null (but not {}) should allow adding to new objects
        //could also add in a true = 1 thing, to have something go from existing (true)
        //to be a count, but that might be unwanted behavior (add with loose eval probably will happen anyways)
        var old = $SM.get(stateName, true);
        //check for NaN (old != old) and non number values
        if (old != old) {
            Engine.log('WARNING: ' + stateName + ' was corrupted (NaN). Resetting to 0.');
            old = 0;
            $SM.set(stateName, old + value, noEvent);
        }
        else if (typeof old != 'number' || typeof value != 'number') {
            Engine.log('WARNING: Can not do math with state:' + stateName + ' or value:' + value + ' because at least one is not a number.');
            err = 1;
        }
        else {
            $SM.set(stateName, old + value, noEvent); //setState handles event and save
        }
        return err;
    },
    //alters multiple number values, return number of fails
    addM: function (parentName?, list?, noEvent?) {
        var err = 0;
        //make sure the parent exists to avoid errors
        if ($SM.get(parentName) === undefined)
            $SM.set(parentName, {}, true);
        for (var k in list) {
            if ($SM.add(parentName + '["' + k + '"]', list[k], true))
                err++;
        }
        if (!noEvent) {
            Engine.saveGame();
            $SM.fireUpdate(parentName);
        }
        return err;
    },
    //return state, undefined or 0
    get: function (stateName?, requestZero?) {
        var whichState = null;
        var fullPath = $SM.buildPath(stateName);
        //catch errors if parent of state doesn't exist
        try {
            whichState = readStatePath(State, stateName);
        }
        catch (e) {
            whichState = undefined;
        }
        //prevents repeated if undefined, null, false or {}, then x = 0 situations
        if ((!whichState || whichState === emptyObjectSentinel) && requestZero)
            return 0;
        else
            return whichState;
    },
    //mainly for local copy use, add(M) can fail so we can't shortcut them
    //since set does not fail, we know state exists and can simply return the object
    setget: function (stateName?, value?, noEvent?) {
        $SM.set(stateName, value, noEvent);
        return readStatePath(State, stateName);
    },
    remove: function (stateName?, noEvent?) {
        var whichState = $SM.buildPath(stateName);
        try {
            removeStatePath(State, stateName);
        }
        catch (e) {
            //it didn't exist in the first place
            Engine.log('WARNING: Tried to remove non-existant state \'' + stateName + '\'.');
        }
        if (!noEvent) {
            Engine.saveGame();
            $SM.fireUpdate(stateName);
        }
    },
    removeBranch: function (stateName?, noEvent?) {
        for (var i in $SM.get(stateName)) {
            if (typeof $SM.get(stateName)[i] == 'object') {
                $SM.removeBranch(stateName + '["' + i + '"]');
            }
        }
        if ($.isEmptyObject($SM.get(stateName))) {
            $SM.remove(stateName);
        }
        if (!noEvent) {
            Engine.saveGame();
            $SM.fireUpdate(stateName);
        }
    },
    //creates full reference from input
    //hopefully this won't ever need to be more complicated
    buildPath: function (input?) {
        var dot = (input.charAt(0) == '[') ? '' : '.'; //if it starts with [foo] no dot to join
        return 'State' + dot + input;
    },
    fireUpdate: function (stateName?, save?) {
        var category = $SM.getCategory(stateName);
        if (stateName === undefined)
            stateName = category = 'all'; //best if this doesn't happen as it will trigger more stuff
        if (category === 'stores' || category === 'income' || category === 'game' || category === 'all') {
            refreshProductionShortages();
        }
        $.Dispatch('stateUpdate').publish({ 'category': category, 'stateName': stateName });
        if (save)
            Engine.saveGame();
    },
    getCategory: function (stateName?) {
        var firstOB = stateName.indexOf('[');
        var firstDot = stateName.indexOf('.');
        var cutoff = null;
        if (firstOB == -1 || firstDot == -1) {
            cutoff = firstOB > firstDot ? firstOB : firstDot;
        }
        else {
            cutoff = firstOB < firstDot ? firstOB : firstDot;
        }
        if (cutoff == -1) {
            return stateName;
        }
        else {
            return stateName.substr(0, cutoff);
        }
    },
    //Use this function to make old save games compatible with new version
    updateOldState: function () {
        var version = $SM.get('version');
        if (typeof version != 'number')
            version = 1.0;
        if (version == 1.0) {
            // v1.1 introduced the Lodge, so get rid of lodgeless hunters
            $SM.remove('outside.workers.hunter', true);
            $SM.remove('income.hunter', true);
            Engine.log('upgraded save to v1.1');
            version = 1.1;
        }
        if (version == 1.1) {
            //v1.2 added the Swamp to the map, so add it to already generated maps
            if ($SM.get('world')) {
                World.placeLandmark(15, World.RADIUS * 1.5, World.TILE.SWAMP, $SM.get('world.map'));
            }
            Engine.log('upgraded save to v1.2');
            version = 1.2;
        }
        if (version == 1.2) {
            //StateManager added, so move data to new locations
            $SM.remove('room.fire');
            $SM.remove('room.temperature');
            $SM.remove('room.buttons');
            if ($SM.get('room')) {
                $SM.set('features.location.room', true);
                $SM.set('game.builder.level', $SM.get('room.builder'));
                $SM.remove('room');
            }
            if ($SM.get('outside')) {
                $SM.set('features.location.outside', true);
                $SM.set('game.population', $SM.get('outside.population'));
                $SM.set('game.buildings', $SM.get('outside.buildings'));
                $SM.set('game.workers', $SM.get('outside.workers'));
                $SM.set('game.outside.seenForest', $SM.get('outside.seenForest'));
                $SM.remove('outside');
            }
            if ($SM.get('world')) {
                $SM.set('features.location.world', true);
                $SM.set('game.world.map', $SM.get('world.map'));
                $SM.set('game.world.mask', $SM.get('world.mask'));
                $SM.set('starved', $SM.get('character.starved', true));
                $SM.set('dehydrated', $SM.get('character.dehydrated', true));
                $SM.remove('world');
                $SM.remove('starved');
                $SM.remove('dehydrated');
            }
            if ($SM.get('ship')) {
                $SM.set('features.location.spaceShip', true);
                $SM.set('game.spaceShip.hull', $SM.get('ship.hull', true));
                $SM.set('game.spaceShip.thrusters', $SM.get('ship.thrusters', true));
                $SM.set('game.spaceShip.seenWarning', $SM.get('ship.seenWarning'));
                $SM.set('game.spaceShip.seenShip', $SM.get('ship.seenShip'));
                $SM.remove('ship');
            }
            if ($SM.get('punches')) {
                $SM.set('character.punches', $SM.get('punches'));
                $SM.remove('punches');
            }
            if ($SM.get('perks')) {
                $SM.set('character.perks', $SM.get('perks'));
                $SM.remove('perks');
            }
            if ($SM.get('thieves')) {
                $SM.set('game.thieves', $SM.get('thieves'));
                $SM.remove('thieves');
            }
            if ($SM.get('stolen')) {
                $SM.set('game.stolen', $SM.get('stolen'));
                $SM.remove('stolen');
            }
            if ($SM.get('cityCleared')) {
                $SM.set('character.cityCleared', $SM.get('cityCleared'));
                $SM.remove('cityCleared');
            }
            $SM.set('version', 1.3);
        }
    },
    /******************************************************************
     * Start of specific state functions
     ******************************************************************/
    //PERKS
    addPerk: function (name?) {
        $SM.set('character.perks["' + name + '"]', true);
        Notifications.notify(null, Engine.Perks[name].notify);
    },
    hasPerk: function (name?) {
        return $SM.get('character.perks["' + name + '"]');
    },
    //INCOME
    setIncome: function (source?, options?) {
        var existing = $SM.get('income["' + source + '"]');
        if (typeof existing != 'undefined') {
            options.timeLeft = existing.timeLeft;
        }
        $SM.set('income["' + source + '"]', options);
    },
    getIncome: function (source?) {
        var existing = $SM.get('income["' + source + '"]');
        if (typeof existing != 'undefined') {
            return existing;
        }
        return {};
    },
    collectIncome: function () {
        var changed = false;
        if (typeof $SM.get('income') != 'undefined' && Engine.activeModule != Space) {
            const indoorSpeed = indoorProductionSpeed(State.game?.temperature?.value);
            for (var source in $SM.get('income')) {
                var income = $SM.get('income["' + source + '"]');
                const indoor = isIndoorProduction(source);
                const previous = typeof income.timeLeft === 'number' ? income.timeLeft : 0;
                // Remaining time uses work-seconds at normal speed, including in old saves.
                income.timeLeft = indoor ? (Math.round(previous * 100) - indoorSpeed) / 100 : previous - 1;
                if (income.timeLeft <= 0) {
                    Engine.log('collection income from ' + source);
                    if (source === 'thieves') {
                        $SM.addStolen(income.stores);
                        $SM.addM('stores', income.stores, true);
                    } else {
                        const missing = missingIncomeMaterials(income.stores);
                        if (!missing.length) {
                            $SM.addM('stores', income.stores, true);
                            productionShortages.get(State)?.delete(source);
                        } else if (isStaffedJob(source)) {
                            const shortages = productionShortages.get(State) ?? new Map<string, readonly ProductionMaterialShortage[]>();
                            shortages.set(source, missing);
                            productionShortages.set(State, shortages);
                        }
                    }
                    changed = true;
                    if (typeof income.delay == 'number') {
                        // Carry fractional work across the boundary so the one-second tick
                        // can sustain a 12.5- or 16.67-second average cycle.
                        income.timeLeft = income.delay + (indoor && previous > 0 ? income.timeLeft : 0);
                    }
                }
            }
        }
        if (changed) {
            $SM.fireUpdate('income', true);
        }
        Engine._incomeTimeout = Engine.setTimeout($SM.collectIncome, 1000);
    },
    //Thieves
    addStolen: function (stores?) {
        for (var k in stores) {
            var old = $SM.get('stores["' + k + '"]', true);
            var short = old + stores[k];
            //if they would steal more than actually owned
            if (short < 0) {
                $SM.add('game.stolen["' + k + '"]', (stores[k] * -1) + short);
            }
            else {
                $SM.add('game.stolen["' + k + '"]', stores[k] * -1);
            }
        }
    },
    startThieves: function () {
        $SM.set('game.thieves', 1);
        $SM.setIncome('thieves', {
            delay: 10,
            stores: {
                'wood': -10,
                'fur': -5,
                'meat': -5
            }
        });
    },
    //Misc
    num: function (name?, craftable?) {
        switch (craftable.type) {
            case 'good':
            case 'tool':
            case 'weapon':
            case 'upgrade':
            case 'special':
                return $SM.get('stores["' + name + '"]', true);
            case 'building':
                return $SM.get('game.buildings["' + name + '"]', true);
        }
    },
    handleStateUpdates: function (e?) {
    }
};
//alias
var $SM = StateManager;
// ── Original MPL-2.0 source: script/header.js ──
/**
 * Module that takes care of header buttons
 */
var Header = {
    init: function (options?) {
        this.options = $.extend(this.options, options);
    },
    options: {}, // Nothing for now
    canTravel: function () {
        return $('div#header div.headerButton').length > 1;
    },
    addLocation: function (text?, id?, module?, before?) {
        const toAdd = $('<div>').attr('id', "location_" + id)
            .addClass('headerButton')
            .text(text).click(function (event) {
            if (Header.canTravel() && Engine.activeModule !== module) {
                Engine.travelTo(module);
            }
            else recordButtonResult(event.originalEvent, false);
        });
        if (before && $(`#location_${before}`).length > 0) {
            return toAdd.insertBefore(`#location_${before}`);
        }
        return toAdd.appendTo($('div#header'));
    }
};
// ── Original MPL-2.0 source: script/notifications.js ──
type NotificationMessage = { text: string; warning?: true | string; highlightQuantities?: boolean };

/**
 * Module that registers the notification box and handles messages
 */
var Notifications = {
    init: function (options?) {
        this.options = $.extend(this.options, options);
        // Create the notifications box
        const elem = $('<div>').attr({
            id: 'notifications',
            className: 'notifications'
        });
        // Create the transparency gradient
        $('<div>').attr('id', 'notifyGradient').appendTo(elem);
        elem.appendTo('div#wrapper');
    },
    options: {}, // Nothing for now
    elem: null,
    notifyQueue: {} as Record<string, NotificationMessage[]>,
    warn: function (module, text: string, heading?: string) {
        Notifications.notify(module, text, false, heading ?? true);
    },
    // Allow notification to the player
    notify: function (module?, text?, noQueue?, warning?: NotificationMessage['warning'], highlightQuantities?: boolean) {
        if (typeof text == 'undefined')
            return;
        if (!/[.!?。！？]$/u.test(text))
            text += ".";
        const message = { text, warning, highlightQuantities };
        if (module != null && Engine.activeModule != module) {
            if (!noQueue) {
                if (typeof this.notifyQueue[module] == 'undefined') {
                    this.notifyQueue[module] = [];
                }
                this.notifyQueue[module].push(message);
            }
        }
        else {
            Notifications.printMessage(message);
        }
        Engine.saveGame();
    },
    clearHidden: function () {
        // To fix some memory usage issues, we clear notifications that have been hidden.
        // We use position().top here, because we know that the parent will be the same, so the position will be the same.
        var bottom = $('#notifyGradient').position().top + $('#notifyGradient').outerHeight(true);
        $('.notification').each(function () {
            if ($(this).position().top > bottom) {
                $(this).remove();
            }
        });
    },
    printMessage: function ({ text, warning, highlightQuantities }: NotificationMessage) {
        const row = $('<div>').addClass('notification').css('opacity', '0');
        if (typeof warning === 'string') {
            $('<strong>').addClass('notification-warning').text(warning).appendTo(row);
            row.append(document.createTextNode(' '));
        }
        else {
            row.toggleClass('notification-warning', warning === true);
        }
        let start = 0;
        if (highlightQuantities) {
            for (const match of text.matchAll(/(?<!\S)[+-]\d+(?:\.\d+)?(?=$|[\s,、，。!?！？)）]|\.(?!\d))/g)) {
                const [quantity] = match;
                row.append(document.createTextNode(text.slice(start, match.index)));
                $('<span>').addClass('field-log-quantity')
                    .attr('data-direction', quantity.startsWith('+') ? 'increase' : 'decrease').text(quantity).appendTo(row);
                start = match.index + quantity.length;
            }
        }
        row.append(document.createTextNode(text.slice(start)));
        row.prependTo('div#notifications').animate({ opacity: 1 }, 500, 'linear', function () {
            // Do this every time we add a new message, this way we never have a large backlog to iterate through. Keeps things faster.
            Notifications.clearHidden();
        });
    },
    printQueue: function (module?) {
        if (typeof this.notifyQueue[module] != 'undefined') {
            while (this.notifyQueue[module].length > 0) {
                Notifications.printMessage(this.notifyQueue[module].shift());
            }
        }
    }
};

function logExpedition(title: string, lines: string[]): void {
    Notifications.notify(null, lines.join(' · '), false, _(title), true);
    const log = document.getElementById('scene-log-slot');
    if (log) log.scrollTop = 0;
}

function addStoreWithLog(module: NativeLocation | null, text: string, item: string, amount: number): void {
    const path = 'stores["' + item + '"]';
    const before = $SM.get(path, true);
    $SM.add(path, amount);
    const gained = $SM.get(path, true) - before;
    Notifications.notify(module, gained > 0 ? text + ' · ' + formatFieldLogItems({ [item]: gained }, _) : text,
        false, undefined, gained > 0);
}

function reportExpeditionDeath(items: ResourceMap): void {
    const lost = formatFieldLogItems(items, _, 'loss');
    logExpedition('fieldLog.expedition.failed', [lost || _('fieldLog.expedition.noLoss')]);
}

function reportExpeditionReturn(departure: ResourceMap | undefined, returned: ResourceMap): void {
    const lines: string[] = [];
    if (departure) {
        const changes = expeditionItemChanges(departure, returned);
        const gained = formatFieldLogItems(changes.gained, _);
        const lost = formatFieldLogItems(changes.lost, _, 'loss');
        if (gained) lines.push(_('fieldLog.event.gained', gained));
        if (lost) lines.push(lost);
        if (!lines.length) lines.push(_('fieldLog.expedition.unchanged'));
    } else {
        const items = formatFieldLogItems(returned, _);
        lines.push(items ? _('fieldLog.expedition.broughtBack', items) : _('fieldLog.expedition.emptyReturn'));
    }
    logExpedition('fieldLog.expedition.returned', lines);
}
// ── Original MPL-2.0 source: script/events.js ──
/**
 * Module that handles the random event system
 */
var Events = {
    EventPool: undefined,
    Global: undefined,
    Room: undefined,
    Outside: undefined,
    Marketing: [],
    eventStack: undefined,
    fought: undefined,
    won: undefined,
    _specialTimers: undefined,
    _enemyAttackTimer: undefined,
    _meditateDmg: undefined,
    paused: undefined,
    _PAUSE_COOLDOWN: undefined,
    _dotTimer: undefined,
    Setpieces: undefined,
    Executioner: undefined,
    Encounters: undefined,
    _eventTimeout: undefined,
    _lastSpecial: undefined,
    _EVENT_TIME_RANGE: [3, 6], // range, in minutes
    _PANEL_FADE: 200,
    _FIGHT_SPEED: 100,
    _EAT_COOLDOWN: 5,
    _MEDS_COOLDOWN: 7,
    _HYPO_COOLDOWN: 7,
    _SHIELD_COOLDOWN: 10,
    _STIM_COOLDOWN: 10,
    _LEAVE_COOLDOWN: 1,
    STUN_DURATION: 4000,
    ENERGISE_MULTIPLIER: 4,
    EXPLOSION_DURATION: 3000,
    ENRAGE_DURATION: 4000,
    MEDITATE_DURATION: 5000,
    BOOST_DURATION: 3000,
    BOOST_DAMAGE: 10,
    DOT_TICK: 1000,
    BLINK_INTERVAL: false as number | false,
    init: function (options?) {
        this.options = $.extend(this.options, options);
        // Build the Event Pool
        Events.EventPool = [].concat(Events.Global, Events.Room, Events.Outside, Events.Marketing);
        Events.eventStack = [];
        Events.scheduleNextEvent();
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(Events.handleStateUpdates);
        //check for stored delayed events
        Events.initDelay();
    },
    options: {}, // Nothing for now
    delayState: 'wait',
    activeScene: null,
    combatIntro: false,
    _combatIntroTimer: undefined as number | undefined,
    cancelCombatIntro: function () {
        clearTimeout(Events._combatIntroTimer);
        Events._combatIntroTimer = undefined;
        Events.combatIntro = false;
    },
    loadScene: function (name?) {
        Events.cancelCombatIntro();
        Engine.log('loading scene: ' + name);
        Events.activeScene = name;
        var scene = Events.activeEvent().scenes[name];
        Events.combatIntro = !!(scene.combat && Engine.activeModule === World && options.onCombatIntroChange);
        // onLoad
        if (scene.onLoad) {
            scene.onLoad();
        }
        // Notify the scene change
        if (scene.notification) {
            Notifications.notify(null, scene.notification);
        }
        // Scene reward
        if (scene.reward) {
            $SM.addM('stores', scene.reward);
        }
        $('#description', Events.eventPanel()).empty();
        $('#buttons', Events.eventPanel()).empty();
        Events.eventPanel().removeAttr('data-event-rewards');
        if (scene.combat) {
            Events.startCombat(scene);
        }
        else {
            Events.startStory(scene);
        }
    },
    startCombat: function (scene: EventScene) {
        Engine.event('game event', 'combat');
        Events.fought = false;
        Events.won = false;
        var desc = $('#description', Events.eventPanel());
        if (scene.notification) $('<div>').addClass('combat-notice').text(scene.notification).appendTo(desc);
        // Draw pause button
        /* Disable for now, because it doesn't work and looks weird
        var pauseBox = $('<div>').attr('id', 'pauseButton').appendTo(desc);
        var pause = new Button.Button({
            id: 'pause',
            text: '',
            cooldown: Events._PAUSE_COOLDOWN,
            click: Events.togglePause
        }).appendTo(pauseBox);
        $('<span>').addClass('text').insertBefore(pause.children('.cooldown'));
        $('<div>').addClass('clear').appendTo(pauseBox);
        Events.setPause(pause, 'set');
        Events.removePause(pause, 'set');
        */
        var fightBox = $('<div>').attr('id', 'fight').appendTo(desc);
        fightBox[0].style.setProperty('--combat-sprite-rows', String(combatSpriteRows.length));
        fightBox[0].style.setProperty('--combat-attack-duration', `${Events._FIGHT_SPEED * 2}ms`);
        const appearance = enemyAppearance(scene);
        const equipped = combatWeaponOrder.find(weapon => Path.outfit?.[weapon] > 0) ?? 'fists';
        Events.createFighterDiv('@', World.health, World.getMaxHealth(), _('scene.hover.player'), wandererSprite(equipped)).attr('id', 'wanderer').appendTo(fightBox);
        const isRegenerativeSubject = scene.enemy === 'immortal wanderer';
        const enemy = Events.createFighterDiv(scene.chara, scene.health, scene.health, scene.enemyName ?? _(appearance.nameId),
            isRegenerativeSubject ? undefined : appearance.portrait).attr('id', 'enemy').appendTo(fightBox);
        if (scene.enemy === SOUTH_RIDGE_GUARD) {
            const art = enemy.find('.fighter-art');
            const portrait = $('<img>').attr({ alt: '', draggable: 'false', class: 'label security-unit-portrait' });
            portrait.one('load', () => art.addClass('security-unit-ready'));
            portrait.one('error', () => portrait.remove());
            art.prepend(portrait);
            portrait.attr('src', '/survival/assets/combat-v1/south-ridge-security.webp');
        }
        if (isRegenerativeSubject) {
            const art = enemy.find('.fighter-art');
            const visual = $('<div>').addClass('boss-visual').prependTo(art);
            const layers = $('<div>').addClass('boss-frames').appendTo(visual);
            const colorAtlas = $('<img>').addClass('boss-sheet').attr({ alt: '', draggable: 'false' })
                .one('load', () => enemy.attr('data-color-ready', ''));
            const asciiAtlas = $('<img>').addClass('boss-sheet').attr({ alt: '', draggable: 'false' })
                .one('load', () => enemy.attr('data-ascii-ready', ''));
            $('<div>').addClass('boss-ascii').append(asciiAtlas).appendTo(layers);
            $('<div>').addClass('boss-color').append(colorAtlas).appendTo(layers);
            $('<div>').addClass('boss-scan').appendTo(visual);
            enemy.attr('data-boss', '');
            fightBox.attr('data-boss-fight', '');
            colorAtlas.attr('src', regenerativeSubjectAtlas);
            asciiAtlas.attr('src', regenerativeSubjectAsciiAtlas);
        }
        // Draw the action buttons
        var btns = $('#buttons', Events.eventPanel());
        var attackBtns = $('<div>').appendTo(btns).attr('id', 'attackButtons');
        let hasUsableWeapon = false;
        for (const weaponName in World.Weapons) {
            const carried = Path.outfit[weaponName];
            if (typeof carried !== 'number' || !(carried > 0)) continue;
            const button = Events.createAttackButton(weaponName).appendTo(attackBtns);
            if (button.hasClass('weaponButton') && !Button.isDisabled(button)) hasUsableWeapon = true;
        }
        if (!hasUsableWeapon) {
            // No weapons? You can punch stuff!
            Events.createAttackButton('fists').prependTo(attackBtns);
        }
        $('<div>').addClass('clear').appendTo(attackBtns);
        var healBtns = $('<div>').appendTo(btns).attr('id', 'healButtons');
        Events.createEatMeatButton().appendTo(healBtns);
        if ((Path.outfit['medicine'] || 0) !== 0) {
            Events.createUseMedsButton().appendTo(healBtns);
        }
        if ((Path.outfit['hypo'] || 0) !== 0) {
            Events.createUseHypoButton().appendTo(healBtns);
        }
        if ((Path.outfit['stim'] ?? 0) > 0) {
            Events.createStimButton().appendTo(healBtns);
        }
        if ($SM.get('stores["kinetic armour"]', true) > 0) {
            Events.createShieldButton().appendTo(healBtns);
        }
        $('<div>').addClass('clear').appendTo(healBtns);
        Events.setHeal(healBtns);
        const specials = (scene.specials ?? []) as { action: (fighter: JQuery) => string | void; delay: number }[];
        const startAttacks = () => {
            Events.startEnemyAttacks();
            Events._specialTimers = specials.map(s => Engine.setInterval(() => {
                const enemy = $('#enemy');
                if (enemy.is('[data-boss]') && enemy.data('hp') <= 0) return;
                const text = s.action(enemy);
                Events.updateFighterDiv(enemy);
                if (text) Events.drawFloatText(text, $('.fighter-effects', enemy));
            }, s.delay * 1000));
        };
        if (Events.combatIntro) {
            Events._specialTimers = [];
            Events._combatIntroTimer = setTimeout(() => {
                Events.cancelCombatIntro();
                startAttacks();
                options.onCombatIntroChange?.();
            }, COMBAT_INTRO_MS);
            // startEvent appends its panel after loadScene returns.
            window.queueMicrotask(() => {
                if (!disposed && Events.combatIntro) options.onCombatIntroChange?.();
            });
        } else startAttacks();
    },
    startEnemyAttacks: (delay?) => {
        if (!Events.activeEvent() || State.district17CombatDefeat) return;
        clearInterval(Events._enemyAttackTimer);
        const scene = Events.activeEvent().scenes[Events.activeScene];
        Events._enemyAttackTimer = Engine.setInterval(Events.enemyAttack, (delay ?? scene.attackDelay) * 1000);
    },
    setStatus: (fighter?, status?) => {
        fighter.data('status', status);
        if (status === 'enraged' && fighter.attr('id') === 'enemy') {
            Events.startEnemyAttacks(0.5);
            setTimeout(() => {
                if (!fighter[0]?.isConnected) return;
                fighter.data('status', 'none');
                if (fighter.is('[data-boss]')) {
                    if (!fighter[0].isConnected || fighter.data('hp') <= 0) return;
                    Events.updateFighterDiv(fighter);
                }
                Events.startEnemyAttacks();
            }, Events.ENRAGE_DURATION);
        }
        if (status === 'meditation') {
            Events._meditateDmg = 0;
            setTimeout(() => {
                fighter.data('status', 'none');
                if (fighter.is('[data-boss]')) Events.updateFighterDiv(fighter);
            }, Events.MEDITATE_DURATION);
        }
        if (status === 'boost') {
            setTimeout(() => {
                fighter.data('status', 'none');
            }, Events.BOOST_DURATION);
        }
    },
    setPause: function (btn?, state?) {
        if (!btn) {
            btn = $('#pause');
        }
        var event = btn.closest('#event');
        var string, log;
        if (state == 'set') {
            string = 'start.';
            log = 'loaded';
        }
        else {
            string = 'resume.';
            log = 'paused';
        }
        btn.children('.text').first().text(_(string));
        Events.paused = (state == 'auto') ? 'auto' : true;
        event.addClass('paused');
        Button.clearCooldown(btn);
        $('#buttons').find('.button').each(function (i?) {
            if ($(this).data('onCooldown')) {
                $(this).children('.cooldown').stop(true, false);
            }
        });
        Engine.log('fight ' + log + '.');
    },
    removePause: function (btn?, state?) {
        if (!btn) {
            btn = $('#pause');
        }
        var event = btn.closest('#event');
        var log, time, target;
        if (state == 'auto' && Events.paused != 'auto') {
            return;
        }
        switch (state) {
            case 'set':
                Button.cooldown(btn, Events._LEAVE_COOLDOWN);
                log = 'started';
                time = Events._LEAVE_COOLDOWN * 1000;
                target = $();
                break;
            case 'end':
                Button.setDisabled(btn, true);
                log = 'ended';
                time = Events._FIGHT_SPEED;
                target = $();
                break;
            case 'auto':
                Button.cooldown(btn);
            /* falls through */
            default:
                log = 'resumed';
                time = Events._PAUSE_COOLDOWN * 1000;
                target = $('#buttons').find('.button');
                break;
        }
        Engine.setTimeout(function () {
            btn.children('.text').first().text(_("ui.native.event.confirm"));
            Events.paused = false;
            event.removeClass('paused');
            target.each(function (i?) {
                if ($(this).data('onCooldown')) {
                    Button.cooldown($(this), 'pause');
                }
            });
            Engine.log('Event ' + log);
        }, time);
    },
    togglePause: function (btn?, auto?) {
        if (!btn) {
            btn = $('#pause');
        }
        if ((auto) && (document.hasFocus() == !Events.paused)) {
            return;
        }
        var f = (Events.paused) ? Events.removePause : Events.setPause;
        var state = (auto) ? 'auto' : false;
        f(btn, state);
    },
    createEatMeatButton: function (cooldown?) {
        if (cooldown == null) {
            cooldown = Events._EAT_COOLDOWN;
        }
        return new Button.Button({
            id: 'eat',
            text: _('eat meat'),
            cooldown: cooldown,
            click: Events.eatMeat,
            cost: { 'cured meat': 1 }
        });
    },
    createUseMedsButton: function (cooldown?) {
        if (cooldown == null) {
            cooldown = Events._MEDS_COOLDOWN;
        }
        return new Button.Button({
            id: 'meds',
            text: _('use meds'),
            cooldown: cooldown,
            click: Events.useMeds,
            cost: { 'medicine': 1 }
        });
    },
    createUseHypoButton: function (cooldown?) {
        if (cooldown == null) {
            cooldown = Events._HYPO_COOLDOWN;
        }
        return new Button.Button({
            id: 'hypo',
            text: _('use hypo'),
            cooldown: cooldown,
            click: Events.useHypo,
            cost: { 'hypo': 1 }
        });
    },
    createShieldButton: function () {
        var btn = new Button.Button({
            id: 'shld',
            text: _('shield'),
            cooldown: Events._SHIELD_COOLDOWN,
            click: Events.useShield
        });
        return btn;
    },
    createStimButton: () => new Button.Button({
        id: 'use-stim',
        text: _('boost'),
        cooldown: Events._STIM_COOLDOWN,
        click: Events.useStim
    }),
    createAttackButton: function (weaponName?) {
        var weapon = World.Weapons[weaponName];
        var cd = weapon.cooldown;
        if (weapon.type == 'unarmed') {
            if ($SM.hasPerk('unarmed master')) {
                cd /= 2;
            }
        }
        var btn = new Button.Button({
            id: 'attack_' + weaponName.replace(/ /g, '-'),
            text: weapon.type === 'unarmed' ? weapon.verb : _(weaponName),
            cooldown: cd,
            click: Events.useWeapon,
            boosted: () => $('#wanderer').data('status') === 'boost',
            cost: weapon.cost
        });
        if (typeof weapon.damage == 'number' && weapon.damage > 0) {
            btn.addClass('weaponButton');
        }
        Events.updateAttackButton(btn, weaponName);
        return btn;
    },
    showCombatItemCount: function (button: JQuery, amount: number) {
        const count = Number.isFinite(amount) ? Math.max(0, amount) : 0;
        let readout = button.children('.combat-item-count');
        if (!readout.length) readout = $('<span>').addClass('combat-item-count').appendTo(button);
        const label = _('ui.native.combat.usesRemaining', count);
        if (readout.text() !== label) readout.text(label);
    },
    updateAttackButton: function (button: JQuery, weaponName: string) {
        const weapon = World.Weapons[weaponName];
        if (weapon.type === 'unarmed') return;
        const cost: ResourceMap = weapon.cost ?? {};
        const uses = Object.entries(cost).map(([item, amount]) => {
            const carried = Path.outfit[item];
            return Number.isFinite(carried) ? Math.max(0, Math.floor(carried / amount)) : 0;
        });
        if (uses.length === 0) {
            Events.showCombatItemCount(button, Path.outfit[weaponName]);
            return;
        }
        const remaining = Math.min(...uses);
        Events.showCombatItemCount(button, remaining);
        Button.setDisabled(button, remaining === 0);
    },
    updateAttackButtons: function () {
        $('#attackButtons > .button').each(function () {
            const weaponName = this.id.slice(7).replace(/-/g, ' ');
            Events.updateAttackButton($(this), weaponName);
        });
    },
    drawFloatText: function (text?, parent?, cb?, effect?: 'hit' | 'heal') {
        $('<div>').text(text).addClass(effect ? `damageText damageText--${effect}` : 'damageText').appendTo(parent).animate({
            'bottom': '70px',
            'opacity': '0'
        }, 700, 'linear', function () {
            $(this).remove();
            cb && cb();
        });
    },
    setHeal: function (healBtns = $('#healButtons')) {
        const supplies: Record<string, string> = { eat: 'cured meat', meds: 'medicine', hypo: 'hypo' };
        const canHeal = World.health < World.getMaxHealth();
        healBtns.children('.button').each(function () {
            const button = $(this);
            const supply = supplies[this.id];
            const carried = Path.outfit?.[supply];
            if (supply) Events.showCombatItemCount(button, carried);
            // Boost and shield require the item but do not consume it.
            if (this.id === 'use-stim') Events.showCombatItemCount(button, Path.outfit?.stim);
            if (this.id === 'shld') Events.showCombatItemCount(button, $SM.get('stores["kinetic armour"]', true));
            const missingSupply = supply && !(carried > 0);
            Button.setDisabled(button, this.id !== 'shld' && (!canHeal || !!missingSupply));
        });
    },
    drawVictoryHealing: function () {
        const buttons = $('#buttons', Events.eventPanel());
        const healBtns = $('<div>').attr('id', 'healButtons').appendTo(buttons);
        Events.createEatMeatButton(0).appendTo(healBtns);
        Events.createUseMedsButton(0).appendTo(healBtns);
        Events.createUseHypoButton(0).appendTo(healBtns);
        $('<div>').addClass('clear').appendTo(healBtns);
        Events.setHeal(healBtns);
    },
    drawRewardText: function (lines: string[], label: string) {
        const panel = Events.eventPanel().attr('data-event-rewards', '');
        if (!lines.some(Boolean)) return;
        const text = $('<div>').addClass('event-reward-text').attr({
            tabindex: 0, role: 'region', 'aria-label': label,
        }).appendTo(panel.find('#description'));
        for (const line of lines) $('<div>').text(line).appendTo(text);
    },
    doHeal: function (healing: string, cured: number) {
        if (Path.outfit[healing] > 0 && World.health < World.getMaxHealth()) {
            Path.outfit[healing]--;
            World.updateSupplies();
            var hp = World.health + cured;
            hp = Math.min(World.getMaxHealth(), hp);
            const restored = hp - World.health;
            World.setHp(hp);
            Events.setHeal();
            if (Events.activeEvent()) {
                const fighter = $('#fight #wanderer');
                if (fighter.length) {
                    fighter.data('hp', hp);
                    Events.updateFighterDiv(fighter);
                    Events.drawFloatText('+' + restored, fighter.find('.fighter-effects'), undefined, healing === 'cured meat' ? 'heal' : undefined);
                } else {
                    Events.updateButtons();
                }
                var takeETbutton = Events.setTakeAll();
                Events.canLeave(takeETbutton);
            }
            return true;
        }
        return false;
    },
    eatMeat: function () {
        if (!Events.doHeal('cured meat', World.meatHeal())) return false;
        AudioEngine.playSound(AudioLibrary.EAT_MEAT);
    },
    useMeds: function () {
        if (!Events.doHeal('medicine', World.medsHeal())) return false;
        AudioEngine.playSound(AudioLibrary.USE_MEDS);
    },
    useHypo: () => {
        if (!Events.doHeal('hypo', World.hypoHeal())) return false;
        AudioEngine.playSound(AudioLibrary.USE_MEDS);
    },
    useShield: (btn?) => {
        const player = $('#wanderer');
        player.data('status', 'shield');
        Events.updateFighterDiv(player);
    },
    useStim: (btn?) => {
        const player = $('#wanderer');
        player.data('status', 'boost');
        Events.dotDamage(player, Events.BOOST_DAMAGE);
        Events.updateFighterDiv(player);
    },
    useWeapon: function (btn?) {
        const boss = $('#enemy[data-boss]');
        if (boss.length && boss.data('hp') <= 0) return false;
        if (Events.activeEvent()) {
            var weaponName = btn.attr('id').substring(7).replace(/-/g, ' ');
            var weapon = World.Weapons[weaponName];
            if (weapon.type == 'unarmed') {
                if (!$SM.get('character.punches'))
                    $SM.set('character.punches', 0);
                $SM.add('character.punches', 1);
                if ($SM.get('character.punches') == 50 && !$SM.hasPerk('boxer')) {
                    $SM.addPerk('boxer');
                }
                else if ($SM.get('character.punches') == 150 && !$SM.hasPerk('martial artist')) {
                    $SM.addPerk('martial artist');
                }
                else if ($SM.get('character.punches') == 300 && !$SM.hasPerk('unarmed master')) {
                    $SM.addPerk('unarmed master');
                }
            }
            if (weapon.cost) {
                var mod = {};
                for (var k in weapon.cost) {
                    if (typeof Path.outfit[k] != 'number' || Path.outfit[k] < weapon.cost[k]) {
                        return false;
                    }
                    mod[k] = -weapon.cost[k];
                }
                for (var m in mod) {
                    Path.outfit[m] += mod[m];
                }
                World.updateSupplies();
                if (Button.isDisabled(btn)) {
                    var validWeapons = false;
                    $('.weaponButton').each(function () {
                        if (!Button.isDisabled($(this)) && $(this).attr('id') != 'attack_fists') {
                            validWeapons = true;
                            return false;
                        }
                    });
                    if (!validWeapons) {
                        // enable or create the punch button
                        var fists = $('#attack_fists');
                        if (fists.length === 0) {
                            Events.createAttackButton('fists').prependTo('#buttons');
                        }
                        else {
                            Button.setDisabled(fists, false);
                        }
                    }
                }
            }
            var dmg = -1;
            if (Math.random() <= World.getHitChance()) {
                dmg = weapon.damage;
                if (typeof dmg == 'number') {
                    if (weapon.type == 'unarmed' && $SM.hasPerk('boxer')) {
                        dmg *= 2;
                    }
                    if (weapon.type == 'unarmed' && $SM.hasPerk('martial artist')) {
                        dmg *= 3;
                    }
                    if (weapon.type == 'unarmed' && $SM.hasPerk('unarmed master')) {
                        dmg *= 2;
                    }
                    if (weapon.type == 'melee' && $SM.hasPerk('barbarian')) {
                        dmg = Math.floor(dmg * 1.5);
                    }
                }
            }
            var attackFn = weapon.type == 'ranged' ? Events.animateRanged : Events.animateMelee;
            // play variation audio for weapon type
            var r = Math.floor(Math.random() * 2) + 1;
            switch (weapon.type) {
                case 'unarmed':
                    AudioEngine.playSound(AudioLibrary['WEAPON_UNARMED_' + r]);
                    break;
                case 'melee':
                    AudioEngine.playSound(AudioLibrary['WEAPON_MELEE_' + r]);
                    break;
                case 'ranged':
                    AudioEngine.playSound(AudioLibrary['WEAPON_RANGED_' + r]);
                    break;
            }
            const wanderer = $('#wanderer');
            setCombatSprite(wanderer.find('.combat-sprite'), wandererSprite(weaponName));
            attackFn(wanderer, dmg, function () {
                const enemy = $('#enemy');
                if (!enemy.length) return;
                const enemyHp = enemy.data('hp');
                const scene = Events.activeEvent().scenes[Events.activeScene];
                const atHealth: Record<string, (fighter: JQuery) => unknown> = scene.atHealth ?? {};
                const explosion = scene.explosion;
                for (const [k, action] of Object.entries(atHealth)) {
                    const hpThreshold = Number(k);
                    if (enemyHp <= hpThreshold && enemyHp + dmg > hpThreshold) {
                        action(enemy);
                    }
                }
                if (enemyHp <= 0 && !Events.won) {
                    // Success!
                    Events.won = true;
                    if (explosion) {
                        Events.explode(enemy, $('#wanderer'), explosion);
                    }
                    else {
                        Events.winFight();
                    }
                }
            });
            return true;
        }
        return false;
    },
    explode: (enemy?, player?, dmg?) => {
        Events.clearTimeouts();
        enemy.addClass('exploding');
        setTimeout(() => {
            if (!enemy[0]?.isConnected || !player[0]?.isConnected) return;
            enemy.removeClass('exploding');
            $('.label', enemy).removeClass('combat-sprite').text(blastPortrait.slice(1, -1));
            Events.damage(enemy, player, dmg, 'ranged', () => {
                if (!Events.checkPlayerDeath()) {
                    Events.winFight();
                }
            });
        }, Events.EXPLOSION_DURATION);
    },
    dotDamage: (target?, dmg?) => {
        const hp = Math.max(0, target.data('hp') - dmg);
        target.data('hp', hp);
        if (target.attr('id') == 'wanderer') {
            World.setHp(hp);
            Events.setHeal();
            if (Events.checkPlayerDeath()) return;
        }
        else if (hp <= 0 && !Events.won) {
            Events.won = true;
            Events.winFight();
        }
        Events.updateFighterDiv(target);
        Events.drawFloatText(`-${dmg}`, $('.fighter-effects', target), undefined, dmg > 0 ? 'hit' : undefined);
    },
    damage: function (fighter?, enemy?, dmg?, type?, cb?) {
        if (!fighter.length || !enemy.length || State.district17CombatDefeat) return;
        if (fighter.is('[data-boss]') && fighter.data('hp') <= 0) return;
        var enemyHp = enemy.data('hp');
        if (enemy.is('[data-boss]') && enemyHp <= 0) return;
        const maxHp = enemy.data('maxHp');
        var msg: string | number = "";
        const shielded = enemy.data('status') === 'shield';
        const energised = fighter.data('status') === 'energised';
        const venomous = fighter.data('status') === 'venomous';
        const meditating = enemy.data('status') === 'meditation';
        if (typeof dmg == 'number') {
            if (dmg < 0) {
                msg = _("ui.native.combat.miss");
                dmg = 0;
            }
            else {
                if (energised) {
                    dmg *= this.ENERGISE_MULTIPLIER;
                }
                if (meditating) {
                    Events._meditateDmg = (Events._meditateDmg ?? 0) + dmg;
                    msg = dmg;
                }
                else {
                    msg = (shielded ? '+' : '-') + dmg;
                    enemyHp = Math.min(maxHp, Math.max(0, enemyHp + (shielded ? dmg : -dmg)));
                    enemy.data('hp', enemyHp);
                    if (fighter.attr('id') == 'enemy') {
                        World.setHp(enemyHp);
                        Events.setHeal();
                    }
                }
                if (venomous && !shielded) {
                    clearInterval(Events._dotTimer);
                    Events._dotTimer = setInterval(() => {
                        Events.dotDamage(enemy, Math.floor(dmg / 2));
                    }, Events.DOT_TICK);
                }
                if (shielded) {
                    // shields break in one hit
                    enemy.data('status', 'none');
                }
                Events.updateFighterDiv(enemy);
                // play variation audio for weapon type
                var r = Math.floor(Math.random() * 2) + 1;
                switch (type) {
                    case 'unarmed':
                        AudioEngine.playSound(AudioLibrary['WEAPON_UNARMED_' + r]);
                        break;
                    case 'melee':
                        AudioEngine.playSound(AudioLibrary['WEAPON_MELEE_' + r]);
                        break;
                    case 'ranged':
                        AudioEngine.playSound(AudioLibrary['WEAPON_RANGED_' + r]);
                        break;
                }
            }
        }
        else {
            if (dmg == 'stun') {
                msg = _('stunned');
                enemy.data('stunned', true);
                setTimeout(() => enemy.data('stunned', false), Events.STUN_DURATION);
            }
        }
        if (energised || venomous) {
            // attack buffs only applies to one hit
            fighter.data('status', 'none');
            Events.updateFighterDiv(fighter);
        }
        if (enemy.attr('id') === 'wanderer' && Events.checkPlayerDeath()) return;
        const impact = typeof dmg === 'number' && dmg > 0 && !shielded && !meditating;
        Events.drawFloatText(msg, $('.fighter-effects', enemy), cb, impact ? 'hit' : undefined);
    },
    animateMelee: function (fighter?, dmg?, callback?) {
        const fromWanderer = fighter.attr('id') === 'wanderer';
        const slot = combatSlots[fromWanderer ? 'wanderer' : 'enemy'];
        const enemy = $(fromWanderer ? '#enemy' : '#wanderer');
        $('.fighter-art', fighter).stop(true, true).attr('data-attacking', 'melee').animate(slot.lunge, Events._FIGHT_SPEED, function () {
            Events.damage(fighter, enemy, dmg, 'melee');
            if (!this.isConnected) return;
            $(this).animate(slot.home, Events._FIGHT_SPEED, function () {
                $(this).removeAttr('data-attacking');
                callback?.call(this);
            });
        });
    },
    animateRanged: function (fighter?, dmg?, callback?) {
        const fromWanderer = fighter.attr('id') === 'wanderer';
        const source = fromWanderer ? 'wanderer' : 'enemy';
        const target = fromWanderer ? 'enemy' : 'wanderer';
        const enemy = $('#' + target);
        $('<div>').attr({ 'aria-hidden': 'true', 'data-source': source }).css(combatSlots[source].shot).addClass('bullet').appendTo('#fight')
            .animate(combatSlots[target].shot, Events._FIGHT_SPEED * 2, 'linear', function () {
            Events.damage(fighter, enemy, dmg, 'ranged');
            $(this).remove();
            if (typeof callback == 'function') {
                callback();
            }
        });
    },
    enemyAttack: function () {
        // Events.togglePause($('#pause'),'auto');
        var scene = Events.activeEvent().scenes[Events.activeScene];
        const enemy = $('#enemy');
        if (enemy.is('[data-boss]') && enemy.data('hp') <= 0) return;
        const stunned = enemy.data('stunned');
        const meditating = enemy.data('status') === 'meditation';
        if (!stunned && !meditating) {
            var toHit = scene.hit;
            toHit *= $SM.hasPerk('evasive') ? 0.8 : 1;
            var dmg = -1;
            if ((Events._meditateDmg ?? 0) > 0) {
                dmg = Events._meditateDmg;
                Events._meditateDmg = 0;
            }
            else if (Math.random() <= toHit) {
                dmg = scene.damage;
            }
            var attackFn = scene.ranged ? Events.animateRanged : Events.animateMelee;
            attackFn($('#enemy'), dmg, Events.checkPlayerDeath);
        }
    },
    checkPlayerDeath: () => {
        if (State.district17CombatDefeat) return true;
        if (!($('#fight #wanderer').data('hp') <= 0)) return false;
        Events.loseFight();
        return true;
    },
    clearTimeouts: () => {
        clearInterval(Events._enemyAttackTimer);
        Events._specialTimers?.forEach(clearInterval);
        clearInterval(Events._dotTimer);
    },
    endFight: function () {
        Events.fought = true;
        Events.clearTimeouts();
        Events.removePause($('#pause'), 'end');
    },
    winFight: function () {
        Engine.setTimeout(function () {
            if (Events.fought) {
                return;
            }
            Events.endFight();
            const enemy = $('#enemy');
            const showVictory = () => {
                if (!enemy[0]?.isConnected) return;
                var scene = Events.activeEvent().scenes[Events.activeScene];
                var leaveBtn: JQuery | false = false;
                var desc = $('#description', Events.eventPanel());
                var btns = $('#buttons', Events.eventPanel());
                desc.empty();
                btns.empty();
                Events.drawRewardText([scene.deathMessage ?? ''], _('ui.native.combat.resultText'));
                var takeETbtn = Events.drawLoot(scene.loot);
                var exitBtns = $('<div>').appendTo(btns).attr('id', 'exitButtons');
                if (scene.buttons) {
                    // Draw the buttons
                    leaveBtn = Events.drawButtons(scene);
                }
                else {
                    leaveBtn = new Button.Button({
                        id: 'leaveBtn',
                        cooldown: Events._LEAVE_COOLDOWN,
                        click: function () {
                            if (scene.nextScene && scene.nextScene != 'end') {
                                Events.loadScene(scene.nextScene);
                            }
                            else {
                                Events.endEvent();
                            }
                        },
                        text: _('leave')
                    });
                    Button.cooldown(leaveBtn.appendTo(exitBtns));
                }
                if (Engine.activeModule === World || !scene.buttons) Events.drawVictoryHealing();
                $('<div>').addClass('clear').appendTo(exitBtns);
                Events.allowLeave(takeETbtn, leaveBtn);
            };
            if (enemy.is('[data-boss]')) {
                const buttons = $('#buttons', Events.eventPanel());
                buttons[0].inert = true;
                const art = enemy.find('.boss-visual');
                const layer = art.find(enemy.is('[data-ascii-ready]') ? '.boss-ascii' : '.boss-color');
                const sprite = layer.find('img');
                const fragments = $('<div>').addClass('boss-fragments').appendTo(art);
                const pose = window.getComputedStyle(sprite[0]).translate;
                fragments.css({ scale: window.getComputedStyle(layer[0].parentElement).scale, transformOrigin: '50% 100%' });
                const columns = 5, rows = 7;
                for (let row = 0; row < rows; row++) {
                    for (let col = 0; col < columns; col++) {
                        const shard = $('<div>').addClass('boss-fragment').append(sprite.clone().css('translate', pose)).appendTo(fragments)[0];
                        shard.style.clipPath = `inset(${100 * row / rows}% ${100 * (columns - col - 1) / columns}% ${100 * (rows - row - 1) / rows}% ${100 * col / columns}%)`;
                        shard.style.setProperty('--shard-x', `${(col - 2) * 33 + (row % 3 - 1) * 15}px`);
                        shard.style.setProperty('--shard-y', `${(row - 3) * 16 - 32}px`);
                        shard.style.setProperty('--shard-turn', `${(col - 2) * 11 + (row % 3 - 1) * 17}deg`);
                        shard.style.setProperty('--shard-delay', `${(rows - row - 1) * 120 + (col * 71 + row * 31) % 190}ms`);
                    }
                }
                const reduced = enemy.closest('dialog').attr('data-motion') === 'false'
                    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                enemy.attr('data-dissolving', '');
                Engine.setTimeout(() => {
                    if (enemy[0].isConnected) buttons[0].inert = false;
                    showVictory();
                }, reduced ? 250 : regenerativeSubjectDefeatMs, true);
            } else {
                enemy.animate({ opacity: 0 }, 300, 'linear', () => Engine.setTimeout(showVictory, 1000, true));
            }
        }, Events._FIGHT_SPEED);
    },
    loseFight: function (gained: ResourceMap = {}) {
        if (State.district17CombatDefeat) return;
        const lost = carriedItems(Path.outfit);
        if (Engine.activeModule === World && World.water > 0) lost.water = World.water;
        const defeat: CombatDefeat = {
            gained, lost,
            maxHealth: World.getMaxHealth(),
            freeCapacity: Math.floor(Path.getFreeSpace()),
            capacity: Path.getCapacity(),
        };
        Events.endFight();
        Events.cancelCombatIntro();
        Events.stopTitleBlink();
        World.setHp(0);
        State.district17CombatDefeat = defeat;
        World.die(true);
        Events.drawCombatDefeat(defeat);
    },
    restoreCombatDefeat: function () {
        const defeat = State.district17CombatDefeat;
        if (!defeat) return false;
        const amounts = (items: ResourceMap) => items && typeof items === 'object' && !Array.isArray(items)
            && Object.values(items).every(amount => Number.isFinite(amount) && amount > 0);
        if (!amounts(defeat.gained) || !amounts(defeat.lost) ||
            ![defeat.maxHealth, defeat.freeCapacity, defeat.capacity].every(Number.isFinite)) {
            delete State.district17CombatDefeat;
            return false;
        }
        World.dead = true;
        World.setHp(0);
        Events.drawCombatDefeat(defeat);
        return true;
    },
    drawCombatDefeat: function (defeat: CombatDefeat) {
        const title = _('ui.native.defeat.title');
        if (!Events.activeEvent()) Events.startEvent({ title, scenes: { start: {} } });
        const panel = Events.eventPanel().removeAttr('data-event-rewards').attr('data-combat-defeat', '');
        panel.find('.eventTitle').text(title);
        const desc = panel.find('#description');
        desc.find('.fighter-art, .bullet, .damageText').stop(true, false);
        desc.empty();
        const stage = $('<div>').addClass('defeat-stage').attr('aria-hidden', 'true').appendTo(desc);
        $('<div>').addClass('defeat-sprite').appendTo(stage);
        const status = $('<div>').attr('id', 'event-expedition-status').appendTo(desc);
        $('<span>').text(_('scene.hover.player')).appendTo(status);
        $('<span>').addClass('expedition-status-health').text(_('event.status.health', 0, defeat.maxHealth)).appendTo(status);
        $('<span>').text(_('ui.map.capacity', defeat.freeCapacity, defeat.capacity)).appendTo(status);
        const summary = $('<div>').addClass('defeat-summary').appendTo(desc);
        for (const kind of ['gained', 'lost'] as const) {
            const section = $('<section>').addClass('defeat-' + kind).appendTo(summary);
            $('<h3>').text(_('ui.native.defeat.' + kind)).appendTo(section);
            const items = Object.entries(defeat[kind]);
            if (!items.length) $('<p>').text(_('ui.native.defeat.empty')).appendTo(section);
            else {
                const list = $('<ul>').attr({
                    tabindex: 0, 'aria-label': _('ui.native.defeat.' + kind),
                }).appendTo(section);
                for (const [item, amount] of items) {
                    const row = $('<li>').appendTo(list);
                    $('<span>').text(_(item)).appendTo(row);
                    $('<span>').addClass('defeat-quantity')
                        .text(_('ui.native.defeat.quantity', Number(amount.toFixed(6)))).appendTo(row);
                }
            }
        }
        $('<p>').addClass('defeat-note').text(_('ui.native.defeat.note')).appendTo(desc);
        const buttons = panel.find('#buttons').empty();
        $('<button>').attr({ id: 'confirm-defeat', type: 'button', autofocus: '' }).addClass('button')
            .text(_('ui.native.defeat.confirm')).on('click', event => {
                const pending = State.district17CombatDefeat === defeat;
                recordButtonResult(event.originalEvent, pending);
                if (!pending) return;
                delete State.district17CombatDefeat;
                Events.endEvent();
                World.returnAfterDeath(true);
                reportExpeditionDeath(defeat.lost);
            }).appendTo(buttons).trigger('focus');
        options.onCombatIntroChange?.();
    },
    pickLoot: function (take: JQuery) {
        const name = take.parent().data('item');
        if (take.data('numLeft') <= 0) return false;
        if (Path.getWeight(name) <= Path.getFreeSpace()) return Events.getLoot(take);

        const lootButtons = take.closest('#lootButtons');
        const menu = lootButtons.find('#dropMenu');
        if (!menu.length) return false;
        const trigger = lootButtons.find<HTMLButtonElement>('.lootMakeRoom');
        menu.data('take', take);
        if (trigger.attr('aria-expanded') === 'true') Events.updateLootDropMenu(lootButtons);
        else {
            trigger[0].focus({ preventScroll: true });
            if (typeof menu[0].showPopover === 'function') menu[0].showPopover();
            else trigger.triggerHandler('click');
        }
        return true;
    },
    drawLootDropMenu: function (lootButtons: JQuery, controls: JQuery) {
        const trigger = $('<button>').attr({ type: 'button', 'aria-controls': 'dropMenu', 'aria-expanded': 'false' })
            .addClass('button lootMakeRoom').text(_('ui.native.loot.makeRoom')).appendTo(controls);
        $('<span>').addClass('loot-drop-chevron').attr('aria-hidden', 'true').appendTo(trigger);
        const menu = $('<section>').attr({ id: 'dropMenu', 'aria-label': _('ui.native.loot.makeRoom') });
        $('<p>').attr('id', 'drop-description').appendTo(menu);
        $('<ul>').addClass('loot-drop-choices').appendTo(menu);
        const setOpen = (opening: boolean) => {
            trigger.attr('aria-expanded', String(opening));
            if (opening) Events.updateLootDropMenu(lootButtons);
            else menu.removeData('take');
        };
        if (typeof menu[0].showPopover === 'function') {
            trigger.attr('popovertarget', 'dropMenu');
            menu.attr('popover', 'auto').appendTo(controls);
            menu[0].addEventListener('beforetoggle', (event: ToggleEvent) => setOpen(event.newState === 'open'));
        } else {
            menu.attr('data-inline', '').prop('hidden', true).appendTo(lootButtons);
            const setInlineOpen = (opening: boolean) => {
                menu.prop('hidden', !opening);
                setOpen(opening);
            };
            trigger.on('click', () => setInlineOpen(menu.prop('hidden')));
            lootButtons.on('keydown', event => {
                if (event.key !== 'Escape' || menu.prop('hidden')) return;
                event.preventDefault();
                event.stopPropagation();
                setInlineOpen(false);
                trigger[0].focus({ preventScroll: true });
            });
        }
    },
    updateLootDropMenu: function (lootButtons: JQuery) {
        const trigger = lootButtons.find('.lootMakeRoom');
        if (trigger.attr('aria-expanded') !== 'true') return;
        const menu = lootButtons.find('#dropMenu');
        const take = menu.data('take') as JQuery | undefined;
        const name = take?.parent().data('item');
        const shortfall = name ? Path.getWeight(name) - Path.getFreeSpace() : 0;
        const target = shortfall > 0 && take?.data('numLeft') > 0 ? take : undefined;
        if (!target) menu.removeData('take');
        menu.children('#drop-description').text(target ? _('ui.native.loot.dropFor', _(name)) : _('ui.native.loot.dropManual'));

        const choices = menu.children('.loot-drop-choices');
        const scrollTop = menu[0].scrollTop;
        const focused = choices[0].contains(document.activeElement) ? document.activeElement.id : '';
        choices.empty();
        for (const [item, amount] of Object.entries<number>(Path.outfit ?? {})) {
            if (!(amount > 0)) continue;
            const weight = Path.getWeight(item);
            const label = _(item);
            const row = $('<li>').appendTo(choices);
            const title = $('<div>').addClass('loot-drop-item').appendTo(row);
            const blueprintItem = item.endsWith(' blueprint') ? item.slice(0, -' blueprint'.length) : '';
            const description = Object.hasOwn(itemHelp, item) ? itemHelp[item]
                : blueprintItem && Object.hasOwn(itemHelp, blueprintItem) ? _('ui.native.loot.dropBlueprintHelp', _(blueprintItem))
                    : item === 'fleet beacon' ? _('ui.native.loot.dropBeaconHelp') : _('ui.native.loot.dropItemHelp');
            $('<strong>').addClass('loot-drop-name').attr({
                tabindex: 0,
                'data-inventory-hint': item,
                'data-inventory-label': label,
                'data-inventory-description': description,
            }).text(_('ui.native.loot.dropItem', label, amount))
                .on('click', function () { this.focus({ preventScroll: true }); }).appendTo(title);
            $('<span>').addClass('loot-drop-weight').text(_('ui.native.loot.unitWeight', weight)).appendTo(title);
            if ((target && item === name) || weight <= 0) continue;
            const count = Math.min(target ? Math.ceil(shortfall / weight) : 1, amount);
            $('<button>').attr({ type: 'button', id: 'drop_' + item.replace(/ /g, '-'), 'aria-label': _('ui.native.loot.dropNamedCount', label, count) })
                .text(_('ui.native.loot.dropCount', count))
                .on('click', event => recordButtonResult(event.originalEvent, Events.dropStuff(lootButtons, item, count, target))).appendTo(row);
        }
        if (!choices.children().length) $('<li>').text(_('ui.native.loot.dropEmpty')).appendTo(choices);
        menu[0].scrollTop = scrollTop;
        if (focused) {
            const buttons = choices.find('button').toArray();
            (buttons.find(button => button.id === focused) ?? buttons[0] ?? trigger[0]).focus({ preventScroll: true });
        }
    },
    drawLootRow: function (name?, num?) {
        var id = name.replace(/ /g, '-');
        var lootRow = $('<div>').attr('id', 'loot_' + id).data('item', name).addClass('lootRow');
        var take = new Button.Button({
            id: 'take_' + id,
            text: _(name) + ' [' + num + ']',
            click: Events.pickLoot
        }).addClass('lootTake').data('numLeft', num).appendTo(lootRow);
        var takeall = new Button.Button({
            id: 'all_take_' + id,
            text: '',
            click: Events.takeAll
        }).addClass('lootTakeAll').appendTo(lootRow);
        $('<span>').addClass('loot-stack-arrow').attr('aria-hidden', 'true').text('←').insertBefore(takeall.children('.cooldown'));
        $('<span>').addClass('loot-stack-label').insertBefore(takeall.children('.cooldown'));
        $('<div>').addClass('clear').appendTo(lootRow);
        return lootRow;
    },
    drawLoot: function (lootList?) {
        var desc = $('#description', Events.eventPanel());
        if (Engine.activeModule === World) {
            const status = $('<div>').attr({ id: 'event-expedition-status', role: 'status' }).appendTo(desc);
            Events.updateExpeditionStatus(status);
        }
        var lootButtons = $('<div>').attr({ 'id': 'lootButtons', 'data-legend': _("ui.native.loot.take") });
        const lootRows = $('<div>').addClass('loot-list').attr({ tabindex: 0, role: 'region', 'aria-label': _('ui.native.loot.list') });
        for (var k in lootList) {
            var loot = lootList[k];
            if (Math.random() < loot.chance) {
                var num = Math.floor(Math.random() * (loot.max - loot.min)) + loot.min;
                var lootRow = Events.drawLootRow(k, num);
                lootRow.appendTo(lootRows);
            }
        }
        lootButtons.appendTo(desc);
        var takeET = null;
        if (lootRows.children().length > 0) {
            lootRows.appendTo(lootButtons);
            var takeETrow = $('<div>').addClass('takeETrow');
            takeET = new Button.Button({
                id: 'loot_takeEverything',
                text: '',
                cooldown: Events._LEAVE_COOLDOWN,
                click: Events.takeEverything
            }).appendTo(takeETrow);
            $('<span>').insertBefore(takeET.children('.cooldown'));
            Events.drawLootDropMenu(lootButtons, takeETrow);
            $('<div>').addClass('clear').appendTo(takeETrow);
            takeETrow.appendTo(lootButtons);
            Events.setTakeAll(lootButtons);
        }
        else {
            var noLoot = $('<div>').addClass('noLoot').text(_("ui.native.loot.empty"));
            noLoot.appendTo(lootButtons);
        }
        return takeET || false;
    },
    updateExpeditionStatus: function (status = $('#event-expedition-status')) {
        if (!status.length || State.district17CombatDefeat) return;

        const rations = Path.outfit?.['cured meat'] || 0;
        const readouts = {
            health: _('event.status.health', World.health, World.getMaxHealth()),
            rations: _('ui.native.world.readout', _('cured meat'), rations),
            water: _('ui.native.outfit.waterAmount', World.water),
            capacity: _('ui.map.capacity', Math.floor(Path.getFreeSpace()), Path.getCapacity()),
        };
        for (const [key, value] of Object.entries(readouts)) {
            let field = status.children('.expedition-status-' + key);
            if (!field.length) field = $('<span>').addClass('expedition-status-' + key).appendTo(status);
            if (field.text() !== value) field.text(value);
        }
    },
    setTakeAll: function (lootButtons?) {
        if (!lootButtons) {
            lootButtons = $('#lootButtons');
        }
        var canTakeSomething = false;
        const freeSpace = Path.getFreeSpace();
        var free = freeSpace;
        var takeETbutton = lootButtons.find('#loot_takeEverything');
        lootButtons.children('.loot-list').children('.lootRow').each(function (i?) {
            var name = $(this).data('item');
            var take = $(this).children('.lootTake').first();
            var takeAll = $(this).children('.lootTakeAll').first();
            var numLeft = take.data('numLeft');
            const weight = Path.getWeight(name);
            var num = Math.min(Math.floor(freeSpace / weight), numLeft);
            const needsSpace = numLeft > 0 && weight > freeSpace;
            take[0].toggleAttribute('data-needs-space', needsSpace);
            takeAll.prop('hidden', needsSpace);
            takeAll.data('numLeft', num);
            free -= numLeft * weight;
            if (num > 0) {
                takeAll.removeClass('disabled');
                canTakeSomething = true;
            }
            else {
                takeAll.addClass('disabled');
            }
            takeAll.children('.loot-stack-label').text(num < numLeft
                ? _("ui.native.loot.takeCount", Math.max(0, num))
                : _("ui.native.loot.takeStack"));
        });
        Button.setDisabled(takeETbutton, !canTakeSomething);
        takeETbutton.data('canTakeEverything', (free >= 0) ? true : false);
        Events.updateLootDropMenu(lootButtons);
        return takeETbutton;
    },
    allowLeave: function (takeETbtn?, leaveBtn?) {
        if (takeETbtn) {
            if (leaveBtn) {
                takeETbtn.data('leaveBtn', leaveBtn);
            }
            Events.canLeave(takeETbtn);
        }
    },
    canLeave: function (btn?) {
        var basetext = (btn.data('canTakeEverything')) ? _('take everything') : _('take all you can');
        var textbox = btn.children('span');
        var takeAndLeave = (btn.data('leaveBtn')) ? btn.data('canTakeEverything') : false;
        var text = _(basetext);
        if (takeAndLeave) {
            Button.cooldown(btn);
            text += _("log.native.trap.conjunction") + btn.data('leaveBtn').text();
        }
        textbox.text(text);
        btn.data('canLeave', takeAndLeave);
    },
    dropStuff: function (lootButtons: JQuery, thing: string, num: number, target?: JQuery) {
        if (!(num > 0 && Path.outfit[thing] >= num)) return false;
        const id = 'take_' + thing.replace(/ /g, '-');
        Engine.log('dropping ' + num + ' ' + thing);
        const lootBtn = $('#' + id, lootButtons);
        if (lootBtn.length > 0) {
            var curNum = lootBtn.data('numLeft');
            if (curNum === 0) {
                lootBtn.stop(true).css('opacity', '');
                Button.setDisabled(lootBtn, false);
            }
            curNum += num;
            lootBtn.text(_(thing) + ' [' + curNum + ']').data('numLeft', curNum);
        }
        else {
            var lootRow = Events.drawLootRow(thing, num);
            lootRow.appendTo(lootButtons.children('.loot-list'));
        }
        Path.outfit[thing] -= num;
        if (target && Path.getWeight(target.parent().data('item')) <= Path.getFreeSpace()) {
            lootButtons.find('#dropMenu').removeData('take');
            if (Events.getLoot(target)) return true;
        }
        World.updateSupplies();
        Events.setTakeAll(lootButtons);
        return true;
    },
    getLoot: function (btn?, stateSkipButtonSet?) {
        var name = btn.attr('id').substring(5).replace(/-/g, ' ');
        if (btn.data('numLeft') > 0) {
            var skipButtonSet = stateSkipButtonSet || false;
            var weight = Path.getWeight(name);
            var freeSpace = Path.getFreeSpace();
            if (weight <= freeSpace) {
                var num = btn.data('numLeft');
                num--;
                btn.data('numLeft', num);
                btn.text(_(name) + ' [' + num + ']');
                var curNum = Path.outfit[name];
                curNum = typeof curNum == 'number' ? curNum : 0;
                Path.outfit[name] = curNum + 1;
                if (!skipButtonSet) {
                    const pickup = document.createEvent('Event');
                    pickup.initEvent('survival:loot-pickup', true, false);
                    btn[0].dispatchEvent(pickup);
                }
                if (num === 0) {
                    Button.setDisabled(btn);
                    btn.animate({ 'opacity': 0 }, 300, 'linear', function () {
                        const row = $(this).parent();
                        const lootRows = row.parent();
                        const lootButtons = lootRows.parent();
                        row.remove();
                        if (!lootRows.children().length) lootButtons.remove();
                    });
                }
                World.updateSupplies();
                if (!skipButtonSet) {
                    Events.setTakeAll();
                }
            }
            return weight <= freeSpace;
        }
        return false;
    },
    takeAll: function (btn?) {
        var target = $('#' + btn.attr('id').substring(4));
        let taken = false;
        for (var k = 0; k < btn.data('numLeft'); k++) {
            taken = Events.getLoot(target, true) || taken;
        }
        Events.setTakeAll();
        return taken;
    },
    takeEverything: function (btn?) {
        let taken = false;
        $('#lootButtons > .loot-list').children('.lootRow').each(function (i?) {
            var target = $(this).children('.lootTakeAll').first();
            if (!target.hasClass('disabled')) {
                taken = Events.takeAll(target) || taken;
            }
        });
        if (btn.data('canLeave')) {
            btn.data('leaveBtn').click();
            return true;
        }
        return taken;
    },
    createFighterDiv: function (chara: string, hp: number, maxhp: number, name: string, sprite?: CombatSprite) {
        const isWanderer = sprite?.startsWith('wanderer');
        var fighter = $('<div>')
            .addClass('fighter')
            .attr('data-portrait', isWanderer ? 'wanderer' : (sprite ?? 'regenerative-subject'))
            .data('hp', hp)
            .data('maxHp', maxhp)
            .data('refname', chara);
        const slot = combatSlots[isWanderer ? 'wanderer' : 'enemy'];
        const art = $('<div>').addClass('fighter-art').attr('aria-hidden', 'true').css(slot.home).appendTo(fighter);
        if (sprite) setCombatSprite($('<div>').addClass('label combat-sprite').appendTo(art), sprite);
        $('<div>').addClass('fighter-effects').appendTo(art);
        const readout = $('<div>').addClass('fighter-readout').appendTo(fighter);
        $('<div>').addClass('fighter-name').text(name).appendTo(readout);
        $('<div>').addClass('hp').appendTo(readout);
        const track = $('<div>').addClass('fighter-hp-track').attr('aria-hidden', 'true').appendTo(readout);
        $('<div>').addClass('fighter-hp-fill').appendTo(track);
        Events.updateFighterDiv(fighter);
        return fighter;
    },
    updateFighterDiv: function (fighter: JQuery) {
        const hp = fighter.data('hp');
        const maxHp = fighter.data('maxHp');
        $('.hp', fighter).text(_('event.status.health', hp, maxHp));
        const percent = maxHp > 0 ? Math.min(100, Math.max(0, 100 * hp / maxHp)) : 0;
        $('.fighter-hp-fill', fighter).css('width', `${percent}%`);
        if (fighter.attr('data-portrait') === 'wanderer') {
            fighter[0]?.toggleAttribute('data-low-health', percent > 0 && percent <= LOW_HEALTH_PERCENT);
        }
        if (fighter.is('[data-boss]:not([data-digital])') && percent <= regenerativeSubjectDigitalThreshold) {
            const visual = fighter.find<HTMLElement>('.boss-visual')[0];
            if (fighter.is('[data-color-ready][data-ascii-ready]')) {
                // Start at the current edge so a hit during the idle scan never jumps.
                const edge = window.getComputedStyle(visual).getPropertyValue('--boss-scan-y');
                visual.style.setProperty('--boss-digital-start', edge);
                fighter.attr('data-digitizing', '');
            }
            fighter.attr('data-digital', '');
        }
        const status = fighter.data('status');
        const hasStatus = status && status !== 'none';
        fighter.attr('class', `fighter${hasStatus ? ` ${status}` : ''}`);
    },
    startStory: function (scene?, victory = false) {
        // Write the text
        var desc = $('#description', Events.eventPanel());
        var leaveBtn: JQuery | false = false;
        if (victory || scene.loot) {
            const label = victory ? _('ui.native.combat.resultText') : _('ui.native.loot.narrative');
            Events.drawRewardText(scene.text ?? [], label);
        } else {
            for (const line of scene.text ?? []) $('<div>').text(line).appendTo(desc);
        }
        if (scene.textarea != null) {
            var ta = $('<textarea>').val(scene.textarea).appendTo(desc);
            if (scene.readonly) {
                ta.prop('readOnly', true);
            }
            Engine.autoSelect('#description textarea');
        }
        // Draw any loot
        var takeETbtn;
        if (scene.loot) {
            takeETbtn = Events.drawLoot(scene.loot);
        }
        // Draw the buttons
        var exitBtns = $('<div>').attr('id', 'exitButtons').appendTo($('#buttons', Events.eventPanel()));
        leaveBtn = Events.drawButtons(scene);
        $('<div>').addClass('clear').appendTo(exitBtns);
        Events.allowLeave(takeETbtn, leaveBtn);
    },
    drawButtons: function (scene?) {
        var btns = $('#exitButtons', Events.eventPanel());
        var btnsList = [];
        for (var id in scene.buttons) {
            var info = scene.buttons[id];
            const cost = {
                ...info.cost
            };
            if (Path.outfit && Path.outfit['glowstone']) {
                delete cost.torch;
            }
            var b = new Button.Button({
                id,
                text: info.text,
                cost,
                click: Events.buttonClick,
                cooldown: info.cooldown,
                purchase: /^buy[A-Z]/.test(id)
            }).appendTo(btns);
            if (typeof info.available == 'function' && !info.available()) {
                Button.setDisabled(b, true);
            }
            if (typeof info.cooldown == 'number') {
                Button.cooldown(b);
            }
            btnsList.push(b);
        }
        Events.updateButtons();
        return (btnsList.length == 1) ? btnsList[0] : false;
    },
    getQuantity: function (store?) {
        if (store === 'water') {
            return World.water;
        }
        if (store === 'hp') {
            return World.health;
        }
        var num = Engine.activeModule == World ? Path.outfit[store] : $SM.get('stores["' + store + '"]', true);
        return isNaN(num) || num < 0 ? 0 : num;
    },
    updateButtons: function () {
        if (State.district17CombatDefeat) return;
        var btns = Events.activeEvent().scenes[Events.activeScene].buttons;
        for (var bId in btns) {
            var b = btns[bId];
            var btnEl = $('#' + bId, Events.eventPanel());
            if (typeof b.available == 'function' && !b.available()) {
                Button.setDisabled(btnEl, true);
            }
            else if (b.cost) {
                const cost = {
                    ...b.cost
                };
                if (Path.outfit && Path.outfit['glowstone']) {
                    delete cost.torch;
                }
                var disabled = false;
                for (var store in cost) {
                    var num = Events.getQuantity(store);
                    if (num < cost[store]) {
                        // Too expensive
                        disabled = true;
                        break;
                    }
                }
                Button.setDisabled(btnEl, disabled);
            }
        }
    },
    buttonClick: function (btn?) {
        var info = Events.activeEvent().scenes[Events.activeScene].buttons[btn.attr('id')];
        // Cost
        var costMod = {};
        if (info.cost) {
            const cost = {
                torch: undefined,
                ...info.cost
            };
            if (Path.outfit && Path.outfit['glowstone']) {
                delete cost.torch;
            }
            for (var store in cost) {
                // Optional recipe fields must not turn carried supplies into NaN.
                if (typeof cost[store] !== 'number' || !Number.isFinite(cost[store])) continue;
                var num = Events.getQuantity(store);
                if (num < cost[store]) {
                    // Too expensive
                    Button.showPurchaseFeedback(btn, 'shortage');
                    return false;
                }
                if (store === 'water') {
                    World.setWater(World.water - cost[store]);
                }
                else if (store === 'hp') {
                    World.setHp(World.health - cost[store]);
                }
                else {
                    costMod[store] = -cost[store];
                }
            }
            if (Engine.activeModule == World) {
                for (var k in costMod) {
                    Path.outfit[k] = (Path.outfit[k] || 0) + costMod[k];
                }
                World.updateSupplies();
            }
            else {
                $SM.addM('stores', costMod);
            }
        }
        if (typeof info.onChoose == 'function') {
            var textarea = Events.eventPanel().find('textarea');
            if (info.onChoose(textarea.length > 0 ? textarea.val() : null) === false) return false;
        }
        // Reward
        if (info.reward) {
            $SM.addM('stores', info.reward);
        }
        Events.updateButtons();
        Button.showPurchaseFeedback(btn, 'success');
        // Notification
        if (info.notification) {
            Notifications.notify(null, info.notification);
        }
        info.onClick && info.onClick();
        // Link
        if (info.link) {
            Events.endEvent();
            window.open(info.link);
            return;
        }
        // Next Event
        if (info.nextEvent) {
            const eventData = Events.Setpieces[info.nextEvent] || Events.Executioner[info.nextEvent];
            Events.switchEvent(eventData);
            return;
        }
        // Next Scene
        if (info.nextScene) {
            if (info.nextScene == 'end') {
                Events.endEvent();
            }
            else {
                var r = Math.random();
                var lowestMatch = null;
                for (var i in info.nextScene) {
                    if (r < Number(i) && (lowestMatch == null || i < lowestMatch)) {
                        lowestMatch = i;
                    }
                }
                if (lowestMatch != null) {
                    Events.loadScene(info.nextScene[lowestMatch]);
                    return;
                }
                Engine.log('ERROR: no suitable scene found');
                Events.endEvent();
            }
        }
    },
    // blinks the browser window title
    blinkTitle: function () {
        var title = document.title;
        // every 3 seconds change title to '*** EVENT ***', then 1.5 seconds later, change it back to the original title.
        Events.BLINK_INTERVAL = setInterval(function () {
            document.title = _("ui.native.title.event");
            Engine.setTimeout(function () { document.title = title; }, 1500, true);
        }, 3000);
    },
    stopTitleBlink: function () {
        clearInterval(Events.BLINK_INTERVAL === false ? undefined : Events.BLINK_INTERVAL);
        Events.BLINK_INTERVAL = false;
    },
    // Makes an event happen!
    triggerEvent: function () {
        if (Events.activeEvent() == null) {
            var possibleEvents = [];
            for (var i in Events.EventPool) {
                var event = Events.EventPool[i];
                if (event.isAvailable()) {
                    possibleEvents.push(event);
                }
            }
            if (possibleEvents.length === 0) {
                Events.scheduleNextEvent(0.5);
                return;
            }
            else {
                var r = Math.floor(Math.random() * (possibleEvents.length));
                Events.startEvent(possibleEvents[r]);
            }
        }
        Events.scheduleNextEvent();
    },
    triggerFight: function () {
        var possibleFights = [];
        for (var i in Events.Encounters) {
            var fight = Events.Encounters[i];
            if (fight.isAvailable()) {
                possibleFights.push(fight);
            }
        }
        var r = Math.floor(Math.random() * (possibleFights.length));
        Events.startEvent(possibleFights[r]);
        // play audio only when fight is possible
        if (possibleFights.length > 0) {
            if (World.getDistance() > 20) {
                // Tier 3
                AudioEngine.playEventMusic(AudioLibrary.ENCOUNTER_TIER_3);
            }
            else if (World.getDistance() > 10) {
                // Tier 2
                AudioEngine.playEventMusic(AudioLibrary.ENCOUNTER_TIER_2);
            }
            else {
                // Tier 1
                AudioEngine.playEventMusic(AudioLibrary.ENCOUNTER_TIER_1);
            }
        }
    },
    activeEvent: function () {
        if (Events.eventStack && Events.eventStack.length > 0) {
            return Events.eventStack[0];
        }
        return null;
    },
    eventPanel: function () {
        return Events.activeEvent().eventPanel;
    },
    switchEvent: (event?) => {
        if (!event) {
            return;
        }
        AudioEngine.stopEventMusic();
        Events.eventPanel().remove();
        Events.activeEvent().eventPanel = null;
        Events.eventStack.shift();
        Events.startEvent(event);
    },
    startEvent: function (event?, options?) {
        if (!event) {
            return;
        }
        event.audio && AudioEngine.playEventMusic(event.audio);
        Engine.event('game event', 'event');
        Engine.keyLock = true;
        Engine.tabNavigation = false;
        Button.saveCooldown = false;
        Events.eventStack.unshift(event);
        event.eventPanel = $('<div>').attr('id', 'event').addClass('eventPanel').css('opacity', '0');
        if (options != null && options.width != null) {
            Events.eventPanel().css('width', options.width);
        }
        $('<div>').addClass('eventTitle').text(Events.activeEvent().title).appendTo(Events.eventPanel());
        $('<div>').attr('id', 'description').appendTo(Events.eventPanel());
        $('<div>').attr('id', 'buttons').appendTo(Events.eventPanel());
        Events.loadScene(options?.startScene ?? 'start');
        (eventHost ? $(eventHost) : $('div#wrapper')).append(Events.eventPanel());
        Events.eventPanel().animate({ opacity: 1 }, Events._PANEL_FADE, 'linear');
        var currentSceneInformation = Events.activeEvent().scenes[Events.activeScene];
        if (currentSceneInformation.blink) {
            Events.blinkTitle();
        }
    },
    scheduleNextEvent: function (scale?) {
        var nextEvent = Math.floor(Math.random() * (Events._EVENT_TIME_RANGE[1] - Events._EVENT_TIME_RANGE[0])) + Events._EVENT_TIME_RANGE[0];
        if (scale > 0) {
            nextEvent *= scale;
        }
        Engine.log('next event scheduled in ' + nextEvent + ' minutes');
        Events._eventTimeout = Engine.setTimeout(Events.triggerEvent, nextEvent * 60 * 1000);
    },
    endEvent: function () {
        const event = Events.activeEvent();
        if (!event) return;
        Events.cancelCombatIntro();
        AudioEngine.stopEventMusic();
        // Cancel a pending entrance too, so closing never queues behind it.
        event.eventPanel.stop(true, false).remove();
        event.eventPanel = null;
        Events.eventStack.shift();
        Engine.log(Events.eventStack.length + ' events remaining');
        Engine.keyLock = false;
        Engine.tabNavigation = true;
        Button.saveCooldown = true;
        if (Events.BLINK_INTERVAL) {
            Events.stopTitleBlink();
        }
        // Force refocus on the body. I hate you, IE.
        $('body').focus();
        options.onEventEnd?.();
    },
    handleStateUpdates: function (e?) {
        if ((e.category == 'stores' || e.category == 'income') && Events.activeEvent() != null) {
            Events.updateButtons();
        }
    },
    initDelay: function () {
        if ($SM.get(Events.delayState)) {
            Events.recallDelay(Events.delayState, Events);
        }
    },
    recallDelay: function (stateName?, target?) {
        var state = $SM.get(stateName);
        for (var i in state) {
            if (typeof (state[i]) == 'object') {
                Events.recallDelay(stateName + '["' + i + '"]', target[i]);
            }
            else {
                if (target && typeof target[i] == 'function') {
                    target[i]();
                }
                else {
                    $SM.remove(stateName);
                }
            }
        }
        if ($.isEmptyObject(state)) {
            $SM.remove(stateName);
        }
    },
    saveDelay: function (action?, stateName?, delay?) {
        var state = Events.delayState + '.' + stateName;
        if (delay) {
            $SM.set(state, delay);
        }
        else {
            delay = $SM.get(state, true);
        }
        var time = Engine.setInterval(function () {
            // update state every half second
            $SM.set(state, ($SM.get(state) - 0.5), true);
        }, 500);
        Engine.setTimeout(function () {
            // outcome realizes. erase countdown
            window.clearInterval(time);
            $SM.remove(state);
            $SM.removeBranch(Events.delayState);
            action();
        }, delay * 1000);
    }
};
// ── Original MPL-2.0 source: script/room.js ──
/**
 * Module that registers the simple room functionality
 */
const roomConditionKeys = {
    temperature: ['freezing', 'cold', 'mild', 'warm', 'hot'],
    fire: ['dead', 'smoldering', 'flickering', 'burning', 'roaring']
};
function roomConditionLog(condition: keyof typeof roomConditionKeys) {
    const value = $SM.get(`game.${condition}.value`);
    const keys = roomConditionKeys[condition];
    const level = keys[Number(value)] ?? keys[0];
    return _(`log.native.room.${condition}`, _(`log.native.room.${condition}.${level}`));
}
var Room = {
    tab: undefined,
    pathDiscovery: undefined,
    _builderTimer: undefined,
    changed: undefined,
    indoorProductionSlowed: false,
    // times in (minutes * seconds * milliseconds)
    _FIRE_COOL_DELAY: 5 * 60 * 1000, // time after a stoke before the fire cools
    _ROOM_WARM_DELAY: 30 * 1000, // time between room temperature updates
    _BUILDER_STATE_DELAY: 0.5 * 60 * 1000, // time between builder state updates
    _STOKE_COOLDOWN: 10, // cooldown to stoke the fire
    _NEED_WOOD_DELAY: 15 * 1000, // from when the stranger shows up, to when you need wood
    openingTimers: {} as NonNullable<NativeRuntime['Room']['openingTimers']>,
    scheduleOpening: function (kind: 'warmth' | 'builder' | 'gather', callback: () => void, delay: number) {
        const duration = Engine.options.doubleTime ? delay / 2 : delay;
        const timer = { dueAt: window.performance.now() + duration, duration };
        Room.openingTimers[kind] = timer;
        return Engine.setTimeout(() => {
            if (Room.openingTimers[kind] === timer) delete Room.openingTimers[kind];
            callback();
        }, delay);
    },
    buttons: {},
    Craftables: {
        'trap': {
            name: _('trap'),
            button: null,
            maximum: 10,
            availableMsg: _('builder says she can make traps to catch any creatures might still be alive out there'),
            buildMsg: _('more traps to catch more creatures'),
            maxMsg: _("more traps won't help now"),
            type: 'building',
            cost: function () {
                var n = $SM.get('game.buildings["trap"]', true);
                return {
                    'wood': 10 + (n * 10)
                };
            },
            audio: AudioLibrary.BUILD_TRAP
        },
        'cart': {
            name: _('cart'),
            button: null,
            maximum: 1,
            availableMsg: _('builder says she can make a cart for carrying wood'),
            buildMsg: _('the rickety cart will carry more wood from the forest'),
            type: 'building',
            cost: function () {
                return {
                    'wood': 30
                };
            },
            audio: AudioLibrary.BUILD_CART
        },
        'hut': {
            name: _('hut'),
            button: null,
            maximum: 20,
            availableMsg: _("builder says there are more wanderers. says they'll work, too."),
            buildMsg: _('builder puts up a hut, out in the forest. says word will get around.'),
            maxMsg: _('no more room for huts.'),
            type: 'building',
            cost: function () {
                var n = $SM.get('game.buildings["hut"]', true);
                return {
                    'wood': 100 + (n * 50)
                };
            },
            audio: AudioLibrary.BUILD_HUT
        },
        'lodge': {
            name: _('lodge'),
            button: null,
            maximum: 1,
            availableMsg: _('villagers could help hunt, given the means'),
            buildMsg: _('the hunting lodge stands in the forest, a ways out of town'),
            type: 'building',
            cost: function () {
                return {
                    wood: 200,
                    fur: 10,
                    meat: 5
                };
            },
            audio: AudioLibrary.BUILD_LODGE
        },
        'trading post': {
            name: _('trading post'),
            button: null,
            maximum: 1,
            availableMsg: _("a trading post would make commerce easier"),
            buildMsg: _("now the nomads have a place to set up shop, they might stick around a while"),
            type: 'building',
            cost: function () {
                return {
                    'wood': 400,
                    'fur': 100
                };
            },
            audio: AudioLibrary.BUILD_TRADING_POST
        },
        'tannery': {
            name: _('tannery'),
            button: null,
            maximum: 1,
            availableMsg: _("builder says leather could be useful. says the villagers could make it."),
            buildMsg: _('tannery goes up quick, on the edge of the village'),
            type: 'building',
            cost: function () {
                return {
                    'wood': 500,
                    'fur': 50
                };
            },
            audio: AudioLibrary.BUILD_TANNERY
        },
        'smokehouse': {
            name: _('smokehouse'),
            button: null,
            maximum: 1,
            availableMsg: _("should cure the meat, or it'll spoil. builder says she can fix something up."),
            buildMsg: _('builder finishes the smokehouse. she looks hungry.'),
            type: 'building',
            cost: function () {
                return {
                    'wood': 600,
                    'meat': 50
                };
            },
            audio: AudioLibrary.BUILD_SMOKEHOUSE
        },
        'workshop': {
            name: _('workshop'),
            button: null,
            maximum: 1,
            availableMsg: _("builder says she could make finer things, if she had the tools"),
            buildMsg: _("workshop's finally ready. builder's excited to get to it"),
            type: 'building',
            cost: function () {
                return {
                    'wood': 800,
                    'leather': 100,
                    'scales': 10
                };
            },
            audio: AudioLibrary.BUILD_WORKSHOP
        },
        'steelworks': {
            name: _('steelworks'),
            button: null,
            maximum: 1,
            availableMsg: _("builder says the villagers could make steel, given the tools"),
            buildMsg: _("a haze falls over the village as the steelworks fires up"),
            type: 'building',
            cost: function () {
                return {
                    'wood': 1500,
                    'iron': 100,
                    'coal': 100
                };
            },
            audio: AudioLibrary.BUILD_STEELWORKS
        },
        'armoury': {
            name: _('armoury'),
            button: null,
            maximum: 1,
            availableMsg: _("builder says it'd be useful to have a steady source of bullets"),
            buildMsg: _("armoury's done, welcoming back the weapons of the past."),
            type: 'building',
            cost: function () {
                return {
                    'wood': 3000,
                    'steel': 100,
                    'sulphur': 50
                };
            },
            audio: AudioLibrary.BUILD_ARMOURY
        },
        'torch': {
            name: _('torch'),
            button: null,
            type: 'tool',
            buildMsg: _('a torch to keep the dark away'),
            cost: function () {
                return {
                    'wood': 1,
                    'cloth': 1
                };
            },
            audio: AudioLibrary.CRAFT_TORCH
        },
        'waterskin': {
            name: _('waterskin'),
            button: null,
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.waterskin"),
            cost: function () {
                return {
                    'leather': 50
                };
            },
            audio: AudioLibrary.CRAFT_WATERSKIN
        },
        'cask': {
            name: _('cask'),
            button: null,
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.cask"),
            cost: function () {
                return {
                    'leather': 100,
                    'iron': 20
                };
            },
            audio: AudioLibrary.CRAFT_CASK
        },
        'water tank': {
            name: _('water tank'),
            button: null,
            type: 'upgrade',
            maximum: 1,
            buildMsg: _('never go thirsty again'),
            cost: function () {
                return {
                    'iron': 100,
                    'steel': 50
                };
            },
            audio: AudioLibrary.CRAFT_WATER_TANK
        },
        'bone spear': {
            name: _('bone spear'),
            button: null,
            type: 'weapon',
            buildMsg: _("log.native.craft.boneSpear"),
            cost: function () {
                return {
                    'wood': 100,
                    'teeth': 5
                };
            },
            audio: AudioLibrary.CRAFT_BONE_SPEAR
        },
        'rucksack': {
            name: _('rucksack'),
            button: null,
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.rucksack"),
            cost: function () {
                return {
                    'leather': 200
                };
            },
            audio: AudioLibrary.CRAFT_RUCKSACK
        },
        'wagon': {
            name: _('wagon'),
            button: null,
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.wagon"),
            cost: function () {
                return {
                    'wood': 500,
                    'iron': 100
                };
            },
            audio: AudioLibrary.CRAFT_WAGON
        },
        'convoy': {
            name: _('convoy'),
            button: null,
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.convoy"),
            cost: function () {
                return {
                    'wood': 1000,
                    'iron': 200,
                    'steel': 100
                };
            },
            audio: AudioLibrary.CRAFT_CONVOY
        },
        'l armour': {
            name: _('l armour'),
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.leatherArmor"),
            cost: function () {
                return {
                    'leather': 200,
                    'scales': 20
                };
            },
            audio: AudioLibrary.CRAFT_LEATHER_ARMOUR
        },
        'i armour': {
            name: _('i armour'),
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.ironArmor"),
            cost: function () {
                return {
                    'leather': 200,
                    'iron': 100
                };
            },
            audio: AudioLibrary.CRAFT_IRON_ARMOUR
        },
        's armour': {
            name: _('s armour'),
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.craft.steelArmor"),
            cost: function () {
                return {
                    'leather': 200,
                    'steel': 100
                };
            },
            audio: AudioLibrary.CRAFT_STEEL_ARMOUR
        },
        'iron sword': {
            name: _('iron sword'),
            button: null,
            type: 'weapon',
            buildMsg: _("log.native.craft.ironSword"),
            cost: function () {
                return {
                    'wood': 200,
                    'leather': 50,
                    'iron': 20
                };
            },
            audio: AudioLibrary.CRAFT_IRON_SWORD
        },
        'steel sword': {
            name: _('steel sword'),
            button: null,
            type: 'weapon',
            buildMsg: _("log.native.craft.steelSword"),
            cost: function () {
                return {
                    'wood': 500,
                    'leather': 100,
                    'steel': 20
                };
            },
            audio: AudioLibrary.CRAFT_STEEL_SWORD
        },
        'rifle': {
            name: _('rifle'),
            type: 'weapon',
            buildMsg: _("log.native.craft.rifle"),
            cost: function () {
                return {
                    'wood': 200,
                    'steel': 50,
                    'sulphur': 50
                };
            },
            audio: AudioLibrary.CRAFT_RIFLE
        }
    },
    TradeGoods: {
        'scales': {
            type: 'good',
            cost: function () {
                return { fur: 150 };
            },
            audio: AudioLibrary.BUY_SCALES
        },
        'teeth': {
            type: 'good',
            cost: function () {
                return { fur: 300 };
            },
            audio: AudioLibrary.BUY_TEETH
        },
        'iron': {
            type: 'good',
            cost: function () {
                return {
                    'fur': 150,
                    'scales': 50
                };
            },
            audio: AudioLibrary.BUY_IRON
        },
        'coal': {
            type: 'good',
            cost: function () {
                return {
                    'fur': 200,
                    'teeth': 50
                };
            },
            audio: AudioLibrary.BUY_COAL
        },
        'steel': {
            type: 'good',
            cost: function () {
                return {
                    'fur': 300,
                    'scales': 50,
                    'teeth': 50
                };
            },
            audio: AudioLibrary.BUY_STEEL
        },
        'medicine': {
            type: 'good',
            cost: function () {
                return {
                    'scales': 50, 'teeth': 30
                };
            },
            audio: AudioLibrary.BUY_MEDICINE
        },
        'bullets': {
            type: 'good',
            cost: function () {
                return {
                    'scales': 10
                };
            },
            audio: AudioLibrary.BUY_BULLETS
        },
        'energy cell': {
            type: 'good',
            cost: function () {
                return {
                    'scales': 10,
                    'teeth': 10
                };
            },
            audio: AudioLibrary.BUY_ENERGY_CELL
        },
        'bolas': {
            type: 'weapon',
            cost: function () {
                return {
                    'teeth': 10
                };
            },
            audio: AudioLibrary.BUY_BOLAS
        },
        'grenade': {
            type: 'weapon',
            cost: function () {
                return {
                    'scales': 100,
                    'teeth': 50
                };
            },
            audio: AudioLibrary.BUY_GRENADES
        },
        'bayonet': {
            type: 'weapon',
            cost: function () {
                return {
                    'scales': 500,
                    'teeth': 250
                };
            },
            audio: AudioLibrary.BUY_BAYONET
        },
        'alien alloy': {
            type: 'good',
            cost: function () {
                return {
                    'fur': 1500,
                    'scales': 750,
                    'teeth': 300
                };
            },
            audio: AudioLibrary.BUY_ALIEN_ALLOY
        },
        'compass': {
            type: 'special',
            maximum: 1,
            cost: function () {
                return {
                    fur: 400,
                    scales: 20,
                    teeth: 10
                };
            },
            audio: AudioLibrary.BUY_COMPASS
        }
    },
    MiscItems: {
        'laser rifle': {
            type: 'weapon'
        }
    },
    name: _("ui.native.location.room"),
    init: function (options?) {
        this.options = $.extend(this.options, options);
        Room.pathDiscovery = Boolean($SM.get('stores["compass"]'));
        Room.openingTimers = {};
        if (Engine._debug) {
            this._ROOM_WARM_DELAY = 5000;
            this._BUILDER_STATE_DELAY = 5000;
            this._STOKE_COOLDOWN = 0;
            this._NEED_WOOD_DELAY = 5000;
        }
        if (typeof $SM.get('features.location.room') == 'undefined') {
            $SM.set('features.location.room', true);
            $SM.set('game.builder.level', -1);
        }
        // If this is the first time playing, the fire is dead and it's freezing. 
        // Otherwise grab past save state temp and fire level.
        $SM.set('game.temperature', $SM.get('game.temperature.value') === undefined ? this.TempEnum.Freezing : $SM.get('game.temperature'));
        $SM.set('game.fire', $SM.get('game.fire.value') === undefined ? this.FireEnum.Dead : $SM.get('game.fire'));
        Room.indoorProductionSlowed = indoorProductionSpeed(State.game?.temperature?.value) < 100 && Room.hasIndoorWorkers();
        // Create the room tab
        this.tab = Header.addLocation(_("ui.native.title.darkRoom"), "room", Room);
        // Create the Room panel
        this.panel = $('<div>')
            .attr('id', "roomPanel")
            .addClass('location')
            .appendTo('div#locationSlider');
        Engine.updateSlider();
        // Create the light button
        new Button.Button({
            id: 'lightButton',
            text: _('ui.action.fire.lightNative'),
            click: Room.lightFire,
            cooldown: Room._STOKE_COOLDOWN,
            width: '80px',
            cost: { 'wood': 5 }
        }).appendTo('div#roomPanel');
        // Create the stoke button
        new Button.Button({
            id: 'stokeButton',
            text: _('ui.action.fire.stokeNative'),
            click: Room.stokeFire,
            cooldown: Room._STOKE_COOLDOWN,
            width: '80px',
            cost: { 'wood': 1 }
        }).appendTo('div#roomPanel');
        // Create the stores container
        $('<div>').attr('id', 'storesContainer').prependTo('div#roomPanel');
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(Room.handleStateUpdates);
        Room.updateButton();
        Room.updateStoresView();
        Room.updateIncomeView();
        Room.updateBuildButtons();
        Room._fireTimer = Engine.setTimeout(Room.coolFire, Room._FIRE_COOL_DELAY);
        Room._tempTimer = Room.scheduleOpening('warmth', Room.adjustTemp, Room._ROOM_WARM_DELAY);
        /*
         * Builder states:
         * 0 - Approaching
         * 1 - Collapsed
         * 2 - Shivering
         * 3 - Sleeping
         * 4 - Helping
         */
        if ($SM.get('game.builder.level') >= 0 && $SM.get('game.builder.level') < 3) {
            Room._builderTimer = Room.scheduleOpening('builder', Room.updateBuilderState, Room._BUILDER_STATE_DELAY);
        }
        // Wood is absent until gathering opens. Restore the pending unlock even
        // if the builder recovered further before this save was reloaded.
        if ($SM.get('game.builder.level') >= 1 && $SM.get('stores.wood') === undefined) {
            Room.scheduleOpening('gather', Room.unlockForest, Room._NEED_WOOD_DELAY);
        }
        Engine.setTimeout($SM.collectIncome, 1000);
        Notifications.notify(Room, roomConditionLog('temperature'));
        Notifications.notify(Room, roomConditionLog('fire'));
    },
    options: {}, // Nothing for now
    onArrival: function (transition_diff?) {
        Room.setTitle();
        if (Room.changed) {
            Notifications.notify(Room, roomConditionLog('fire'));
            Notifications.notify(Room, roomConditionLog('temperature'));
            Room.changed = false;
        }
        if ($SM.get('game.builder.level') == 3) {
            $SM.add('game.builder.level', 1);
            $SM.setIncome('builder', {
                delay: 10,
                stores: { 'wood': 2 }
            });
            Room.updateIncomeView();
            Notifications.notify(Room, _("the stranger is standing by the fire. she says she can help. says she builds things."));
            Room.updateBuildButtons();
        }
        Engine.moveStoresView(null, transition_diff);
        Room.setMusic();
    },
    TempEnum: {
        fromInt: function (value?) {
            for (var k in this) {
                if (typeof this[k].value != 'undefined' && this[k].value == value) {
                    return this[k];
                }
            }
            return null;
        },
        Freezing: { value: 0, text: bundledChineseTemplate('log.native.room.temperature.freezing') },
        Cold: { value: 1, text: bundledChineseTemplate('log.native.room.temperature.cold') },
        Mild: { value: 2, text: bundledChineseTemplate('log.native.room.temperature.mild') },
        Warm: { value: 3, text: bundledChineseTemplate('log.native.room.temperature.warm') },
        Hot: { value: 4, text: bundledChineseTemplate('log.native.room.temperature.hot') }
    },
    FireEnum: {
        fromInt: function (value?) {
            for (var k in this) {
                if (typeof this[k].value != 'undefined' && this[k].value == value) {
                    return this[k];
                }
            }
            return null;
        },
        Dead: { value: 0, text: bundledChineseTemplate('log.native.room.fire.dead') },
        Smoldering: { value: 1, text: bundledChineseTemplate('log.native.room.fire.smoldering') },
        Flickering: { value: 2, text: bundledChineseTemplate('log.native.room.fire.flickering') },
        Burning: { value: 3, text: bundledChineseTemplate('log.native.room.fire.burning') },
        Roaring: { value: 4, text: bundledChineseTemplate('log.native.room.fire.roaring') }
    },
    setTitle: function () {
        var title = $SM.get('game.fire.value') < 2 ? _("ui.native.title.darkRoom") : _("ui.native.title.firelitRoom");
        if (Engine.activeModule == this) {
            document.title = title;
        }
        $('div#location_room').text(title);
    },
    updateButton: function () {
        var light = $('#lightButton.button');
        var stoke = $('#stokeButton.button');
        if ($SM.get('game.fire.value') == Room.FireEnum.Dead.value && stoke.css('display') != 'none') {
            stoke.hide();
            light.show();
            if (stoke.hasClass('disabled')) {
                Button.cooldown(light);
            }
        }
        else if (light.css('display') != 'none') {
            stoke.show();
            light.hide();
            if (light.hasClass('disabled')) {
                Button.cooldown(stoke);
            }
        }
        if (!$SM.get('stores.wood')) {
            light.addClass('free');
            stoke.addClass('free');
        }
        else {
            light.removeClass('free');
            stoke.removeClass('free');
        }
    },
    _fireTimer: null,
    _tempTimer: null,
    lightFire: function () {
        var wood = $SM.get('stores.wood');
        if (wood < 5) {
            Notifications.warn(null, _("not enough wood to get the fire going"));
            Button.clearCooldown($('#lightButton.button'));
            return false;
        }
        else if (wood > 4) {
            $SM.set('stores.wood', wood - 5);
        }
        $SM.set('game.fire', Room.FireEnum.Burning);
        AudioEngine.playSound(AudioLibrary.LIGHT_FIRE);
        Room.onFireChange(true);
    },
    stokeFire: function () {
        var wood = $SM.get('stores.wood');
        if (wood === 0) {
            Notifications.warn(null, _("log.native.room.fuelEmpty"));
            Button.clearCooldown($('#stokeButton.button'));
            return false;
        }
        if (wood > 0) {
            $SM.set('stores.wood', wood - 1);
        }
        if ($SM.get('game.fire.value') < 4) {
            $SM.set('game.fire', Room.FireEnum.fromInt($SM.get('game.fire.value') + 1));
        }
        AudioEngine.playSound(AudioLibrary.STOKE_FIRE);
        Room.onFireChange(true);
    },
    onFireChange: function (manual = false) {
        if (Engine.activeModule != Room) {
            Room.changed = true;
        }
        // Player actions can come from the camp console while another task is open.
        const logLocation = manual ? null : Room;
        Notifications.notify(logLocation, roomConditionLog('fire'), true);
        if ($SM.get('game.fire.value') > 1 && $SM.get('game.builder.level') < 0) {
            $SM.set('game.builder.level', 0);
            Notifications.notify(logLocation, _("log.native.room.firelight"));
            Room._builderTimer = Room.scheduleOpening('builder', Room.updateBuilderState, Room._BUILDER_STATE_DELAY);
        }
        window.clearTimeout(Room._fireTimer);
        Room._fireTimer = Engine.setTimeout(Room.coolFire, Room._FIRE_COOL_DELAY);
        Room.updateButton();
        Room.setTitle();
        // only update music if in the room
        if (Engine.activeModule == Room) {
            Room.setMusic();
        }
    },
    coolFire: function () {
        var wood = $SM.get('stores.wood');
        if ($SM.get('game.fire.value') <= Room.FireEnum.Flickering.value &&
            $SM.get('game.builder.level') > 3 && wood > 0) {
            Notifications.notify(Room, _("builder stokes the fire"), true);
            $SM.set('stores.wood', wood - 1);
            $SM.set('game.fire', Room.FireEnum.fromInt($SM.get('game.fire.value') + 1));
        }
        if ($SM.get('game.fire.value') > 0) {
            $SM.set('game.fire', Room.FireEnum.fromInt($SM.get('game.fire.value') - 1));
            Room._fireTimer = Engine.setTimeout(Room.coolFire, Room._FIRE_COOL_DELAY);
            Room.onFireChange();
        }
    },
    adjustTemp: function () {
        var old = $SM.get('game.temperature.value');
        if ($SM.get('game.temperature.value') > 0 && $SM.get('game.temperature.value') > $SM.get('game.fire.value')) {
            $SM.set('game.temperature', Room.TempEnum.fromInt($SM.get('game.temperature.value') - 1));
            Notifications.notify(Room, roomConditionLog('temperature'), true);
        }
        if ($SM.get('game.temperature.value') < 4 && $SM.get('game.temperature.value') < $SM.get('game.fire.value')) {
            $SM.set('game.temperature', Room.TempEnum.fromInt($SM.get('game.temperature.value') + 1));
            Notifications.notify(Room, roomConditionLog('temperature'), true);
        }
        if ($SM.get('game.temperature.value') != old) {
            Room.changed = true;
        }
        Room._tempTimer = Room.scheduleOpening('warmth', Room.adjustTemp, Room._ROOM_WARM_DELAY);
    },
    hasIndoorWorkers: function () {
        return Object.entries(State.game?.workers ?? {}).some(([job, count]) => count > 0 && isIndoorProduction(job));
    },
    updateProductionNotice: function () {
        const speed = indoorProductionSpeed(State.game?.temperature?.value);
        const staffed = Room.hasIndoorWorkers();
        const slowed = staffed && speed < 100;
        if (slowed === Room.indoorProductionSlowed) return;
        Room.indoorProductionSlowed = slowed;
        if (slowed) Notifications.warn(null, _("log.native.room.productionCold", 100 - speed));
        else if (staffed) Notifications.notify(null, _("log.native.room.productionRecovered"));
    },
    unlockForest: function () {
        // A delayed/restored callback must never reset an existing stockpile or
        // register another outside panel and production subscription.
        if ($SM.get('stores.wood') !== undefined) return;
        $SM.set('stores.wood', 4);
        Outside.init();
        Notifications.notify(Room, _("log.native.room.wind"));
        Notifications.warn(Room, _("log.native.room.fuelLow"));
        Engine.event('progress', 'outside');
    },
    updateBuilderState: function () {
        var lBuilder = $SM.get('game.builder.level');
        if (lBuilder === 0) {
            Notifications.notify(Room, _("a ragged stranger stumbles through the door and collapses in the corner"));
            lBuilder = $SM.setget('game.builder.level', 1);
            Room.scheduleOpening('gather', Room.unlockForest, Room._NEED_WOOD_DELAY);
        }
        else if (lBuilder < 3 && $SM.get('game.temperature.value') >= Room.TempEnum.Warm.value) {
            var msg: string | number = "";
            switch (lBuilder) {
                case 1:
                    msg = _("the stranger shivers, and mumbles quietly. her words are unintelligible.");
                    break;
                case 2:
                    msg = _("the stranger in the corner stops shivering. her breathing calms.");
                    break;
            }
            Notifications.notify(Room, msg);
            if (lBuilder < 3) {
                lBuilder = $SM.setget('game.builder.level', lBuilder + 1);
            }
        }
        if (lBuilder < 3) {
            Room._builderTimer = Room.scheduleOpening('builder', Room.updateBuilderState, Room._BUILDER_STATE_DELAY);
        }
        Engine.saveGame();
    },
    updateStoresView: function () {
        var stores = $('div#stores');
        var resources = $('div#resources');
        var special = $('div#special');
        var weapons = $('div#weapons');
        var needsAppend = false, rNeedsAppend = false, sNeedsAppend = false, wNeedsAppend = false, newRow = false;
        if (stores.length === 0) {
            stores = $('<div>').attr({
                'id': 'stores',
                'data-legend': _("ui.native.stores.title")
            }).css('opacity', 0);
            needsAppend = true;
        }
        if (resources.length === 0) {
            resources = $('<div>').attr({
                id: 'resources'
            }).css('opacity', 0);
            rNeedsAppend = true;
        }
        if (special.length === 0) {
            special = $('<div>').attr({
                id: 'special'
            }).css('opacity', 0);
            sNeedsAppend = true;
        }
        if (weapons.length === 0) {
            weapons = $('<div>').attr({
                'id': 'weapons',
                'data-legend': _("ui.native.stores.weapons")
            }).css('opacity', 0);
            wNeedsAppend = true;
        }
        for (var k in $SM.get('stores')) {
            if (k.indexOf('blueprint') > 0) {
                // don't show blueprints
                continue;
            }
            const good = Room.Craftables[k] ||
                Room.TradeGoods[k] ||
                Room.TradeGoods[k] ||
                Room.MiscItems[k] ||
                Fabricator.Craftables[k];
            const type = good ? good.type : null;
            var location;
            switch (type) {
                case 'upgrade':
                    // Don't display upgrades on the Room screen
                    continue;
                case 'building':
                    // Don't display buildings either
                    continue;
                case 'weapon':
                    location = weapons;
                    break;
                case 'special':
                    location = special;
                    break;
                default:
                    location = resources;
                    break;
            }
            var id = "row_" + k.replace(/ /g, '-');
            var row = $('div#' + id, location);
            var num = $SM.get('stores["' + k + '"]');
            if (typeof num != 'number' || isNaN(num)) {
                // No idea how counts get corrupted, but I have reason to believe that they occassionally do.
                // Build a little fence around it!
                num = 0;
                $SM.set('stores["' + k + '"]', 0);
            }
            var lk = _(k);
            // thieves?
            if (typeof $SM.get('game.thieves') == 'undefined' && num > 5000 && $SM.get('features.location.world')) {
                $SM.startThieves();
            }
            if (row.length === 0) {
                row = $('<div>').attr('id', id).addClass('storeRow');
                $('<div>').addClass('row_key').text(lk).appendTo(row);
                $('<div>').addClass('row_val').text(Math.floor(num)).appendTo(row);
                $('<div>').addClass('clear').appendTo(row);
                var curPrev = null;
                location.children().each(function (i?) {
                    var child = $(this);
                    var cName = child.children('.row_key').text();
                    if (cName < lk) {
                        curPrev = child.attr('id');
                    }
                });
                if (curPrev == null) {
                    row.prependTo(location);
                }
                else {
                    row.insertAfter(location.find('#' + curPrev));
                }
                newRow = true;
            }
            else {
                $('div#' + row.attr('id') + ' > div.row_val', location).text(Math.floor(num));
            }
        }
        if (rNeedsAppend && resources.children().length > 0) {
            resources.prependTo(stores);
            resources.animate({ opacity: 1 }, 300, 'linear');
        }
        if (sNeedsAppend && special.children().length > 0) {
            special.appendTo(stores);
            special.animate({ opacity: 1 }, 300, 'linear');
        }
        if (needsAppend && stores.find('div.storeRow').length > 0) {
            stores.appendTo('div#storesContainer');
            stores.animate({ opacity: 1 }, 300, 'linear');
        }
        if (wNeedsAppend && weapons.children().length > 0) {
            weapons.appendTo('div#storesContainer');
            weapons.animate({ opacity: 1 }, 300, 'linear');
        }
        if (newRow) {
            Room.updateIncomeView();
        }
        if ($("div#outsidePanel").length) {
            Outside.updateVillage();
        }
        if ($SM.get('stores.compass') && !Room.pathDiscovery) {
            Room.pathDiscovery = true;
            Path.openPath();
        }
    },
    updateIncomeView: function () {
        var stores = $('div#resources');
        if (stores.length === 0 || typeof $SM.get('income') == 'undefined')
            return;
        const temperature = State.game?.temperature?.value;
        $('div.storeRow', stores).each(function (index?, element?) {
            const el = $(element);
            $('div.tooltip', el).remove();
            var ttPos = index > 10 ? 'top right' : 'bottom right';
            var tt = $('<div>').addClass('tooltip ' + ttPos);
            var storeName = el.attr('id').substring(4).replace('-', ' ');
            let totalPerTenSeconds = 0;
            for (var incomeSource in $SM.get('income')) {
                var income = $SM.get('income["' + incomeSource + '"]');
                for (var store in income.stores) {
                    if (store == storeName && income.stores[store] !== 0) {
                        if (!Number.isFinite(income.delay) || income.delay <= 0) continue;
                        const delay = productionCycleSeconds(incomeSource, income.delay, temperature);
                        $('<div>').addClass('row_key').text(_(incomeSource)).appendTo(tt);
                        $('<div>')
                            .addClass('row_val')
                            .text(Engine.getIncomeMsg(income.stores[store], Number(delay.toFixed(2))))
                            .appendTo(tt);
                        totalPerTenSeconds += Number(income.stores[store]) * 10 / delay;
                    }
                }
            }
            if (tt.children().length > 0) {
                const total = Number(totalPerTenSeconds.toFixed(2));
                $('<div>').addClass('total row_key').text(_("ui.native.production.total")).appendTo(tt);
                $('<div>').addClass('total row_val').text(Engine.getIncomeMsg(total, 10)).appendTo(tt);
                tt.appendTo(el);
            }
        });
    },
    buy: function (buyBtn?) {
        var thing = $(buyBtn).attr('buildThing');
        var good = Room.TradeGoods[thing];
        var numThings = $SM.get('stores["' + thing + '"]', true);
        if (numThings < 0)
            numThings = 0;
        if (good.maximum <= numThings) {
            return false;
        }
        var storeMod = {};
        var cost = good.cost();
        for (var k in cost) {
            var have = $SM.get('stores["' + k + '"]', true);
            if (have < cost[k]) {
                Notifications.warn(Room, _('not enough {0}', _(k)));
                Button.showPurchaseFeedback(buyBtn, 'shortage');
                return false;
            }
            else {
                storeMod[k] = have - cost[k];
            }
        }
        $SM.setM('stores', storeMod);
        addStoreWithLog(Room, good.buildMsg, thing, 1);
        Button.showPurchaseFeedback(buyBtn, 'success');
        // audio
        AudioEngine.playSound(AudioLibrary.BUY);
    },
    build: function (buildBtn?) {
        var thing = $(buildBtn).attr('buildThing');
        if ($SM.get('game.temperature.value') <= Room.TempEnum.Cold.value) {
            Notifications.warn(Room, _("builder just shivers"), _("log.native.room.tooCold"));
            return false;
        }
        var craftable = Room.Craftables[thing];
        var numThings = 0;
        switch (craftable.type) {
            case 'good':
            case 'weapon':
            case 'tool':
            case 'upgrade':
                numThings = $SM.get('stores["' + thing + '"]', true);
                break;
            case 'building':
                numThings = $SM.get('game.buildings["' + thing + '"]', true);
                break;
        }
        if (numThings < 0)
            numThings = 0;
        if (craftable.maximum <= numThings) {
            return false;
        }
        var storeMod = {};
        var cost = craftable.cost();
        for (var k in cost) {
            var have = $SM.get('stores["' + k + '"]', true);
            if (have < cost[k]) {
                Notifications.warn(Room, _('not enough {0}', _(k)));
                Button.showActionShortage($(buildBtn));
                return false;
            }
            else {
                storeMod[k] = have - cost[k];
            }
        }
        $SM.setM('stores', storeMod);
        switch (craftable.type) {
            case 'good':
            case 'weapon':
            case 'upgrade':
            case 'tool':
                addStoreWithLog(Room, craftable.buildMsg, thing, 1);
                break;
            case 'building':
                Notifications.notify(Room, craftable.buildMsg);
                $SM.add('game.buildings["' + thing + '"]', 1);
                break;
        }
        // audio
        switch (craftable.type) {
            case 'weapon':
            case 'upgrade':
            case 'tool':
                AudioEngine.playSound(AudioLibrary.CRAFT);
                break;
            case 'building':
                AudioEngine.playSound(AudioLibrary.BUILD);
                break;
        }
    },
    needsWorkshop: function (type?) {
        return type == 'weapon' || type == 'upgrade' || type == 'tool';
    },
    craftUnlocked: function (thing?) {
        if (Room.buttons[thing]) {
            return true;
        }
        if ($SM.get('game.builder.level') < 4)
            return false;
        var craftable = Room.Craftables[thing];
        if (Room.needsWorkshop(craftable.type) && $SM.get('game.buildings["' + 'workshop' + '"]', true) === 0)
            return false;
        var cost = craftable.cost();
        //show button if one has already been built
        if ($SM.get('game.buildings["' + thing + '"]') > 0) {
            Room.buttons[thing] = true;
            return true;
        }
        // Show buttons if we have at least 1/2 the wood, and all other components have been seen.
        if ($SM.get('stores.wood', true) < cost['wood'] * 0.5) {
            return false;
        }
        for (var c in cost) {
            if (!$SM.get('stores["' + c + '"]')) {
                return false;
            }
        }
        Room.buttons[thing] = true;
        //don't notify if it has already been built before
        if (!$SM.get('game.buildings["' + thing + '"]')) {
            Notifications.notify(Room, craftable.availableMsg);
        }
        return true;
    },
    buyUnlocked: function (thing?) {
        if (Room.buttons[thing]) {
            return true;
        }
        else if ($SM.get('game.buildings["trading post"]', true) > 0) {
            if (thing == 'compass' || typeof $SM.get('stores["' + thing + '"]') != 'undefined') {
                // Allow the purchase of stuff once you've seen it
                return true;
            }
        }
        return false;
    },
    updateBuildButtons: function () {
        var buildSection = $('#buildBtns');
        var needsAppend = false;
        if (buildSection.length === 0) {
            buildSection = $('<div>').attr({ 'id': 'buildBtns', 'data-legend': _("ui.native.construction.build") }).css('opacity', 0);
            needsAppend = true;
        }
        var craftSection = $('#craftBtns');
        var cNeedsAppend = false;
        if (craftSection.length === 0 && $SM.get('game.buildings["workshop"]', true) > 0) {
            craftSection = $('<div>').attr({ 'id': 'craftBtns', 'data-legend': _("ui.native.construction.craft") }).css('opacity', 0);
            cNeedsAppend = true;
        }
        var buySection = $('#buyBtns');
        var bNeedsAppend = false;
        if (buySection.length === 0 && $SM.get('game.buildings["trading post"]', true) > 0) {
            buySection = $('<div>').attr({ 'id': 'buyBtns', 'data-legend': _("ui.native.construction.buy") }).css('opacity', 0);
            bNeedsAppend = true;
        }
        for (var k in Room.Craftables) {
            var craftable = Room.Craftables[k];
            var max = $SM.num(k, craftable) + 1 > craftable.maximum;
            if (craftable.button == null) {
                if (Room.craftUnlocked(k)) {
                    var loc = Room.needsWorkshop(craftable.type) ? craftSection : buildSection;
                    craftable.button = new Button.Button({
                        id: 'build_' + k.replace(/ /g, '-'),
                        cost: craftable.cost(),
                        text: _(k),
                        click: Room.build,
                        width: '80px',
                        ttPos: loc.children().length > 10 ? 'top right' : 'bottom right'
                    }).css('opacity', 0).attr('buildThing', k).appendTo(loc).animate({ opacity: 1 }, 300, 'linear');
                }
            }
            else {
                // refresh the tooltip
                var costTooltip = $('.tooltip', craftable.button);
                costTooltip.empty();
                var cost = craftable.cost();
                for (var c in cost) {
                    $("<div>").addClass('row_key').attr('data-resource-key', c).text(_(c)).appendTo(costTooltip);
                    $("<div>").addClass('row_val').text(cost[c]).appendTo(costTooltip);
                }
                if (max && !craftable.button.hasClass('disabled')) {
                    Notifications.notify(Room, craftable.maxMsg);
                }
            }
            if (max) {
                Button.setDisabled(craftable.button, true);
            }
            else {
                Button.setDisabled(craftable.button, false);
            }
        }
        for (var g in Room.TradeGoods) {
            var good = Room.TradeGoods[g];
            var goodsMax = $SM.num(g, good) + 1 > good.maximum;
            if (good.button == null) {
                if (Room.buyUnlocked(g)) {
                    good.button = new Button.Button({
                        id: 'build_' + g,
                        cost: good.cost(),
                        text: _(g),
                        click: Room.buy,
                        purchase: true,
                        width: '80px',
                        ttPos: buySection.children().length > 10 ? 'top right' : 'bottom right'
                    }).css('opacity', 0).attr('buildThing', g).appendTo(buySection).animate({ opacity: 1 }, 300, 'linear');
                }
            }
            else {
                // refresh the tooltip
                var goodsCostTooltip = $('.tooltip', good.button);
                goodsCostTooltip.empty();
                var goodCost = good.cost();
                for (var gc in goodCost) {
                    $("<div>").addClass('row_key').attr('data-resource-key', gc).text(_(gc)).appendTo(goodsCostTooltip);
                    $("<div>").addClass('row_val').text(goodCost[gc]).appendTo(goodsCostTooltip);
                }
                if (goodsMax && !good.button.hasClass('disabled')) {
                    Notifications.notify(Room, good.maxMsg);
                }
            }
            if (goodsMax) {
                Button.setDisabled(good.button, true);
            }
            else {
                Button.setDisabled(good.button, false);
            }
        }
        if (needsAppend && buildSection.children().length > 0) {
            buildSection.appendTo('div#roomPanel').animate({ opacity: 1 }, 300, 'linear');
        }
        if (cNeedsAppend && craftSection.children().length > 0) {
            craftSection.appendTo('div#roomPanel').animate({ opacity: 1 }, 300, 'linear');
        }
        if (bNeedsAppend && buildSection.children().length > 0) {
            buySection.appendTo('div#roomPanel').animate({ opacity: 1 }, 300, 'linear');
        }
    },
    compassTooltip: function (direction?) {
        var ttPos = $('div#resources').children().length > 10 ? 'top right' : 'bottom right';
        var tt = $('<div>').addClass('tooltip ' + ttPos);
        $('<div>').addClass('row_key').text(_('the compass points ' + direction)).appendTo(tt);
        tt.appendTo($('#row_compass'));
    },
    handleStateUpdates: function (e?) {
        if (e.category == 'stores') {
            Room.updateStoresView();
            Room.updateBuildButtons();
        }
        else if (e.category == 'income') {
            Room.updateStoresView();
            Room.updateIncomeView();
        }
        else if (e.stateName.indexOf('game.buildings') === 0) {
            Room.updateBuildButtons();
        }
        else if (e.stateName === 'game.temperature' || e.stateName === 'game.temperature.value') {
            $('#workers .worker-cold-badge').prop('hidden', indoorProductionSpeed(State.game?.temperature?.value) === 100);
            Room.updateIncomeView();
            Room.updateProductionNotice();
        }
        else if (e.stateName.indexOf('game.workers') === 0) {
            Room.updateProductionNotice();
        }
    },
    setMusic() {
        // set music based on fire level
        var fireValue = $SM.get('game.fire.value');
        switch (fireValue) {
            case 0:
                AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_FIRE_DEAD);
                break;
            case 1:
                AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_FIRE_SMOLDERING);
                break;
            case 2:
                AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_FIRE_FLICKERING);
                break;
            case 3:
                AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_FIRE_BURNING);
                break;
            case 4:
                AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_FIRE_ROARING);
                break;
        }
    }
};
// ── Original MPL-2.0 source: script/outside.js ──
/**
 * Module that registers the outdoors functionality
 */
var Outside = {
    tab: undefined,
    _popTimeout: undefined,
    name: _("ui.native.location.outside"),
    _STORES_OFFSET: 0,
    _GATHER_DELAY: 60,
    _TRAPS_DELAY: 90,
    _POP_DELAY: [0.5, 3],
    _HUT_ROOM: 4,
    _INCOME: {
        'gatherer': {
            name: _('gatherer'),
            delay: 10,
            stores: {
                'wood': 1
            }
        },
        'hunter': {
            name: _('hunter'),
            delay: 10,
            stores: {
                'fur': 0.5,
                'meat': 0.5
            }
        },
        'trapper': {
            name: _('trapper'),
            delay: 10,
            stores: {
                'meat': -1,
                'bait': 1
            }
        },
        'tanner': {
            name: _('tanner'),
            delay: 10,
            stores: {
                'fur': -5,
                'leather': 1
            }
        },
        'charcutier': {
            name: _('charcutier'),
            delay: 10,
            stores: {
                'meat': -5,
                'wood': -5,
                'cured meat': 1
            }
        },
        'iron miner': {
            name: _('iron miner'),
            delay: 10,
            stores: {
                'cured meat': -1,
                'iron': 1
            }
        },
        'coal miner': {
            name: _('coal miner'),
            delay: 10,
            stores: {
                'cured meat': -1,
                'coal': 1
            }
        },
        'sulphur miner': {
            name: _('sulphur miner'),
            delay: 10,
            stores: {
                'cured meat': -1,
                'sulphur': 1
            }
        },
        'steelworker': {
            name: _('steelworker'),
            delay: 10,
            stores: {
                'iron': -1,
                'coal': -1,
                'steel': 1
            }
        },
        'armourer': {
            name: _('armourer'),
            delay: 10,
            stores: {
                'steel': -1,
                'sulphur': -1,
                'bullets': 1
            }
        }
    },
    TrapDrops: [
        {
            rollUnder: 0.5,
            name: 'fur'
        },
        {
            rollUnder: 0.75,
            name: 'meat'
        },
        {
            rollUnder: 0.85,
            name: 'scales'
        },
        {
            rollUnder: 0.93,
            name: 'teeth'
        },
        {
            rollUnder: 0.995,
            name: 'cloth'
        },
        {
            rollUnder: 1.0,
            name: 'charm'
        }
    ],
    init: function (options?) {
        this.options = $.extend(this.options, options);
        if (Engine._debug) {
            this._GATHER_DELAY = 0;
            this._TRAPS_DELAY = 0;
        }
        // Create the outside tab
        this.tab = Header.addLocation(_("ui.native.title.silentCity"), "outside", Outside);
        // Create the Outside panel
        this.panel = $('<div>').attr('id', "outsidePanel")
            .addClass('location')
            .appendTo('div#locationSlider');
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(Outside.handleStateUpdates);
        if (typeof $SM.get('features.location.outside') == 'undefined') {
            $SM.set('features.location.outside', true);
            if (!$SM.get('game.buildings'))
                $SM.set('game.buildings', {});
            if (!$SM.get('game.population'))
                $SM.set('game.population', 0);
            if (!$SM.get('game.workers'))
                $SM.set('game.workers', {});
        }
        this.updateVillage();
        Outside.updateWorkersView();
        Outside.updateVillageIncome();
        Engine.updateSlider();
        // Create the gather button
        new Button.Button({
            id: 'gatherButton',
            text: _('ui.action.gatherNative'),
            click: Outside.gatherWood,
            cooldown: Outside._GATHER_DELAY,
            width: '80px'
        }).appendTo('div#outsidePanel');
        Outside.updateTrapButton();
    },
    getMaxPopulation: function () {
        return $SM.get('game.buildings["hut"]', true) * Outside._HUT_ROOM;
    },
    increasePopulation: function () {
        var space = Outside.getMaxPopulation() - $SM.get('game.population');
        if (space > 0) {
            var num = Math.floor(Math.random() * (space / 2) + space / 2);
            if (num === 0)
                num = 1;
            if (num < 30) {
                Notifications.notify(null, CAMP_ARRIVAL_NOTICE);
            }
            else {
                Notifications.notify(null, _("log.native.camp.booming"));
            }
            Engine.log('population increased by ' + num);
            $SM.add('game.population', num);
        }
        Outside.schedulePopIncrease();
    },
    killVillagers: function (num?) {
        $SM.add('game.population', num * -1);
        if ($SM.get('game.population') < 0) {
            $SM.set('game.population', 0);
        }
        var remaining = Outside.getNumGatherers();
        if (remaining < 0) {
            var gap = -remaining;
            for (var k in $SM.get('game.workers')) {
                var numWorkers = $SM.get('game.workers["' + k + '"]');
                if (numWorkers < gap) {
                    gap -= numWorkers;
                    $SM.set('game.workers["' + k + '"]', 0);
                }
                else {
                    $SM.add('game.workers["' + k + '"]', gap * -1);
                    break;
                }
            }
        }
    },
    destroyHuts: function (num?, allowEmpty?) {
        var dead = 0;
        for (var i = 0; i < num; i++) {
            var population = $SM.get('game.population', true);
            var rate = population / Outside._HUT_ROOM;
            var full = Math.floor(rate);
            // by default this is used to destroy full or half-full huts
            // pass allowEmpty to include empty huts in the armageddon
            var huts = (allowEmpty) ? $SM.get('game.buildings["hut"]', true) : Math.ceil(rate);
            if (!huts) {
                break;
            }
            // random can be 0 but not 1; however, 0 as a target is useless
            var target = Math.floor(Math.random() * huts) + 1;
            var inhabitants = 0;
            if (target <= full) {
                inhabitants = Outside._HUT_ROOM;
            }
            else if (target == full + 1) {
                inhabitants = population % Outside._HUT_ROOM;
            }
            $SM.set('game.buildings["hut"]', ($SM.get('game.buildings["hut"]') - 1));
            if (inhabitants) {
                Outside.killVillagers(inhabitants);
                dead += inhabitants;
            }
        }
        // this method returns the total number of victims, for further actions
        return dead;
    },
    schedulePopIncrease: function () {
        var nextIncrease = Math.floor(Math.random() * (Outside._POP_DELAY[1] - Outside._POP_DELAY[0])) + Outside._POP_DELAY[0];
        Engine.log('next population increase scheduled in ' + nextIncrease + ' minutes');
        Outside._popTimeout = Engine.setTimeout(Outside.increasePopulation, nextIncrease * 60 * 1000);
    },
    updateWorkersView: function () {
        var workers = $('div#workers');
        // If our population is 0 and we don't already have a workers view,
        // there's nothing to do here.
        if (!workers.length && $SM.get('game.population') === 0)
            return;
        var needsAppend = false;
        if (workers.length === 0) {
            needsAppend = true;
            workers = $('<div>').attr('id', 'workers').css('opacity', 0);
        }
        var numGatherers = $SM.get('game.population');
        var gatherer = $('div#workers_row_gatherer', workers);
        for (var k in $SM.get('game.workers')) {
            var lk = _(k);
            var workerCount = $SM.get('game.workers["' + k + '"]');
            var row = $('div#workers_row_' + k.replace(' ', '-'), workers);
            if (row.length === 0) {
                row = Outside.makeWorkerRow(k, workerCount);
                var curPrev = null;
                workers.children().each(function (i?) {
                    var child = $(this);
                    var cName = child.children('.row_key').text();
                    if (cName != 'gatherer') {
                        if (cName < lk) {
                            curPrev = child.attr('id');
                        }
                    }
                });
                if (curPrev == null && gatherer.length === 0) {
                    row.prependTo(workers);
                }
                else if (curPrev == null) {
                    row.insertAfter(gatherer);
                }
                else {
                    row.insertAfter(workers.find('#' + curPrev));
                }
            }
            else {
                $('div#' + row.attr('id') + ' > div.row_val > span', workers).text(workerCount);
            }
            numGatherers -= workerCount;
            if (workerCount === 0) {
                $('.dnBtn', row).addClass('disabled');
                $('.dnManyBtn', row).addClass('disabled');
            }
            else {
                $('.dnBtn', row).removeClass('disabled');
                $('.dnManyBtn', row).removeClass('disabled');
            }
        }
        if (gatherer.length === 0) {
            gatherer = Outside.makeWorkerRow('gatherer', numGatherers);
            gatherer.prependTo(workers);
        }
        else {
            $('div#workers_row_gatherer > div.row_val > span', workers).text(numGatherers);
        }
        if (numGatherers === 0) {
            $('.upBtn', '#workers').addClass('disabled');
            $('.upManyBtn', '#workers').addClass('disabled');
        }
        else {
            $('.upBtn', '#workers').removeClass('disabled');
            $('.upManyBtn', '#workers').removeClass('disabled');
        }
        if (needsAppend && workers.children().length > 0) {
            workers.appendTo('#outsidePanel').animate({ opacity: 1 }, 300, 'linear');
        }
    },
    getNumGatherers: function () {
        var num = $SM.get('game.population');
        for (var k in $SM.get('game.workers')) {
            num -= $SM.get('game.workers["' + k + '"]');
        }
        return num;
    },
    makeWorkerRow: function (key?, num?) {
        var name = Outside._INCOME[key].name;
        if (!name)
            name = key;
        var row = $('<div>')
            .attr('key', key)
            .attr('id', 'workers_row_' + key.replace(' ', '-'))
            .addClass('workerRow');
        $('<div>').addClass('row_key').text(name).appendTo(row);
        if (isIndoorProduction(key)) {
            row.attr('tabindex', 0);
            $('<span>').addClass('worker-cold-badge')
                .prop('hidden', indoorProductionSpeed(State.game?.temperature?.value) === 100)
                .text(_("ui.workspace.productionColdBadge")).appendTo(row);
        }
        var val = $('<div>').addClass('row_val').appendTo(row);
        $('<span>').text(num).appendTo(val);
        if (key != 'gatherer') {
            $('<div>').addClass('upBtn').appendTo(val).click([1], Outside.increaseWorker);
            $('<div>').addClass('dnBtn').appendTo(val).click([1], Outside.decreaseWorker);
            $('<div>').addClass('upManyBtn').appendTo(val).click([10], Outside.increaseWorker);
            $('<div>').addClass('dnManyBtn').appendTo(val).click([10], Outside.decreaseWorker);
        }
        $('<div>').addClass('clear').appendTo(row);
        return row;
    },
    increaseWorker: function (btn?) {
        var worker = $(this).closest('.workerRow').attr('key');
        if (Outside.getNumGatherers() > 0) {
            var increaseAmt = Math.min(Outside.getNumGatherers(), btn.data);
            Engine.log('increasing ' + worker + ' by ' + increaseAmt);
            $SM.add('game.workers["' + worker + '"]', increaseAmt);
        }
        else recordButtonResult(btn.originalEvent, false);
    },
    decreaseWorker: function (btn?) {
        var worker = $(this).closest('.workerRow').attr('key');
        if ($SM.get('game.workers["' + worker + '"]') > 0) {
            var decreaseAmt = Math.min($SM.get('game.workers["' + worker + '"]') || 0, btn.data);
            Engine.log('decreasing ' + worker + ' by ' + decreaseAmt);
            $SM.add('game.workers["' + worker + '"]', decreaseAmt * -1);
        }
        else recordButtonResult(btn.originalEvent, false);
    },
    updateVillageRow: function (name?, num?, village?) {
        var id = 'building_row_' + name.replace(' ', '-');
        var lname = _(name);
        var row = $('div#' + id, village);
        if (row.length === 0 && num > 0) {
            row = $('<div>').attr('id', id).addClass('storeRow');
            $('<div>').addClass('row_key').text(lname).appendTo(row);
            $('<div>').addClass('row_val').text(num).appendTo(row);
            $('<div>').addClass('clear').appendTo(row);
            var curPrev = null;
            village.children().each(function (i?) {
                var child = $(this);
                if (child.attr('id') != 'population') {
                    var cName = child.children('.row_key').text();
                    if (cName < lname) {
                        curPrev = child.attr('id');
                    }
                }
            });
            if (curPrev == null) {
                row.prependTo(village);
            }
            else {
                row.insertAfter('#' + curPrev);
            }
        }
        else if (num > 0) {
            $('div#' + row.attr('id') + ' > div.row_val', village).text(num);
        }
        else if (num === 0) {
            row.remove();
        }
    },
    updateVillage: function (ignoreStores?) {
        var village = $('div#village');
        var population = $('div#population');
        var needsAppend = false;
        if (village.length === 0) {
            needsAppend = true;
            village = $('<div>').attr('id', 'village').css('opacity', 0);
            population = $('<div>').attr('id', 'population').appendTo(village);
        }
        for (var k in $SM.get('game.buildings')) {
            if (k == 'trap') {
                var numTraps = $SM.get('game.buildings["' + k + '"]');
                var numBait = $SM.get('stores.bait', true);
                var traps = numTraps - numBait;
                traps = traps < 0 ? 0 : traps;
                Outside.updateVillageRow(k, traps, village);
                Outside.updateVillageRow('baited trap', numBait > numTraps ? numTraps : numBait, village);
            }
            else {
                if (Outside.checkWorker(k)) {
                    Outside.updateWorkersView();
                }
                Outside.updateVillageRow(k, $SM.get('game.buildings["' + k + '"]'), village);
            }
        }
        /// TRANSLATORS : pop is short for population.
        population.text(_("ui.native.camp.population") + $SM.get('game.population') + '/' + this.getMaxPopulation());
        var hasPeeps;
        if ($SM.get('game.buildings["hut"]', true) === 0) {
            hasPeeps = false;
            village.attr('data-legend', _("ui.native.camp.ruins"));
        }
        else {
            hasPeeps = true;
            village.attr('data-legend', _("ui.native.camp.settlement"));
        }
        if (needsAppend && village.children().length > 1) {
            village.prependTo('#outsidePanel');
            village.animate({ opacity: 1 }, 300, 'linear');
        }
        if (hasPeeps && typeof Outside._popTimeout == 'undefined') {
            Outside.schedulePopIncrease();
        }
        this.setTitle();
        if (!ignoreStores && Engine.activeModule === Outside && village.children().length > 1) {
            $('#storesContainer').css({ top: village.height() + 26 + Outside._STORES_OFFSET + 'px' });
        }
    },
    checkWorker: function (name?) {
        var jobMap = {
            'lodge': ['hunter', 'trapper'],
            'tannery': ['tanner'],
            'smokehouse': ['charcutier'],
            'iron mine': ['iron miner'],
            'coal mine': ['coal miner'],
            'sulphur mine': ['sulphur miner'],
            'steelworks': ['steelworker'],
            'armoury': ['armourer']
        };
        var jobs = jobMap[name];
        var added = false;
        if (typeof jobs == 'object') {
            for (var i = 0, len = jobs.length; i < len; i++) {
                var job = jobs[i];
                if (typeof $SM.get('game.buildings["' + name + '"]') == 'number' &&
                    typeof $SM.get('game.workers["' + job + '"]') != 'number') {
                    Engine.log('adding ' + job + ' to the workers list');
                    $SM.set('game.workers["' + job + '"]', 0);
                    added = true;
                }
            }
        }
        return added;
    },
    updateVillageIncome: function () {
        for (var worker in Outside._INCOME) {
            var income = Outside._INCOME[worker];
            var num = worker == 'gatherer' ? Outside.getNumGatherers() : $SM.get('game.workers["' + worker + '"]');
            if (typeof num == 'number') {
                var stores = { animate: undefined, length: undefined, find: undefined, appendTo: undefined, push: undefined };
                if (num < 0)
                    num = 0;
                var needsUpdate = false;
                var curIncome = $SM.getIncome(worker);
                for (var store in income.stores) {
                    stores[store] = income.stores[store] * num;
                    if (curIncome[store] != stores[store])
                        needsUpdate = true;
                }
                if (needsUpdate) {
                    $SM.setIncome(worker, {
                        delay: income.delay,
                        stores: stores
                    });
                }
            }
        }
        Room.updateIncomeView();
    },
    updateTrapButton: function () {
        var btn = $('div#trapsButton');
        if ($SM.get('game.buildings["trap"]', true) > 0) {
            if (btn.length === 0) {
                new Button.Button({
                    id: 'trapsButton',
                    text: _('ui.action.trapsNative'),
                    click: Outside.checkTraps,
                    cooldown: Outside._TRAPS_DELAY,
                    width: '80px'
                }).appendTo('div#outsidePanel');
            }
            else {
                Button.setDisabled(btn, false);
            }
        }
        else {
            if (btn.length > 0) {
                Button.setDisabled(btn, true);
            }
        }
    },
    setTitle: function () {
        var numHuts = $SM.get('game.buildings["hut"]', true);
        var title;
        if (numHuts === 0) {
            title = _("ui.native.title.silentCity");
        }
        else if (numHuts == 1) {
            title = _("ui.native.title.lonelyShelter");
        }
        else if (numHuts <= 4) {
            title = _("ui.native.title.windbreaks");
        }
        else if (numHuts <= 8) {
            title = _("ui.native.title.streetCorner");
        }
        else if (numHuts <= 14) {
            title = _("ui.native.title.survivorsDistrict");
        }
        else {
            title = _("ui.native.title.livelyDistrict");
        }
        if (Engine.activeModule == this) {
            document.title = title;
        }
        $('#location_outside').text(title);
    },
    onArrival: function (transition_diff?) {
        Outside.setTitle();
        Outside.revealForest(Outside);
        Outside.updateTrapButton();
        Outside.updateVillage(true);
        Engine.moveStoresView($('#village'), transition_diff);
        // set music
        var numberOfHuts = $SM.get('game.buildings["hut"]', true);
        if (numberOfHuts === 0) {
            AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_SILENT_FOREST);
        }
        else if (numberOfHuts == 1) {
            AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_LONELY_HUT);
        }
        else if (numberOfHuts <= 4) {
            AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_TINY_VILLAGE);
        }
        else if (numberOfHuts <= 8) {
            AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_MODEST_VILLAGE);
        }
        else if (numberOfHuts <= 14) {
            AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_LARGE_VILLAGE);
        }
        else {
            AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_RAUCOUS_VILLAGE);
        }
    },
    revealForest: function (logLocation: NativeLocation | null) {
        if (!$SM.get('game.outside.seenForest')) {
            Notifications.notify(logLocation, _("log.native.camp.graySky"));
            $SM.set('game.outside.seenForest', true);
        }
    },
    reportHarvest: function (action: 'gather' | 'traps', rewards: Record<string, number>) {
        const event = document.createEvent('CustomEvent');
        event.initCustomEvent('survival:harvest', false, false, { action, rewards });
        document.dispatchEvent(event);
    },
    gatherWood: function () {
        // Harvest actions also run without navigating to Outside.
        Outside.revealForest(null);
        var gatherAmt = $SM.get('game.buildings["cart"]', true) > 0 ? 50 : 10;
        addStoreWithLog(null, _("log.native.camp.gatherWood"), 'wood', gatherAmt);
        Outside.reportHarvest('gather', { wood: gatherAmt });
        AudioEngine.playSound(AudioLibrary.GATHER_WOOD);
    },
    checkTraps: function () {
        Outside.revealForest(null);
        const drops: ResourceMap = {};
        var numTraps = $SM.get('game.buildings["trap"]', true);
        var numBait = $SM.get('stores.bait', true);
        var numDrops = numTraps + (numBait < numTraps ? numBait : numTraps);
        for (var i = 0; i < numDrops; i++) {
            var roll = Math.random();
            for (var j in Outside.TrapDrops) {
                var drop = Outside.TrapDrops[j];
                if (roll < drop.rollUnder) {
                    drops[drop.name] = (drops[drop.name] ?? 0) + 1;
                    break;
                }
            }
        }
        const priorStock = Object.keys(drops).map(item => [item, $SM.get('stores["' + item + '"]', true)] as const);
        var baitUsed = numBait < numTraps ? numBait : numTraps;
        drops['bait'] = -baitUsed;
        $SM.addM('stores', drops);
        const gained: ResourceMap = Object.create(null);
        for (const [item, before] of priorStock) {
            const amount = $SM.get('stores["' + item + '"]', true) - before;
            if (amount > 0) gained[item] = amount;
        }
        const items = formatFieldLogItems(gained, _);
        Notifications.notify(null, items ? _("log.native.trap.harvest", items) : _("log.native.trap.noHarvest"), false, undefined, !!items);
        Outside.reportHarvest('traps', drops);
        AudioEngine.playSound(AudioLibrary.CHECK_TRAPS);
    },
    handleStateUpdates: function (e?) {
        if (e.category == 'stores') {
            Outside.updateVillage();
        }
        else if (e.stateName.indexOf('game.buildings') === 0) {
            Outside.updateVillage();
            Outside.updateTrapButton();
        }
        else if (e.stateName.indexOf('game.workers') === 0 || e.stateName.indexOf('game.population') === 0) {
            Outside.updateVillage();
            Outside.updateWorkersView();
            Outside.updateVillageIncome();
        }
    }
};
// ── Original MPL-2.0 source: script/world.js ──
var World = {
    departureOutfit: undefined as ResourceMap | undefined,
    health: undefined,
    water: undefined,
    hp: undefined,
    ship: undefined,
    dir: undefined,
    state: undefined,
    curPos: undefined,
    danger: undefined,
    foodMove: undefined,
    waterMove: undefined,
    starvation: undefined,
    thirst: undefined,
    fightMove: undefined,
    seenAll: undefined,
    dead: undefined,
    usedOutposts: undefined,
    RADIUS: 30,
    VILLAGE_POS: [30, 30],
    TILE: {
        VILLAGE: 'A',
        IRON_MINE: 'I',
        COAL_MINE: 'C',
        SULPHUR_MINE: 'S',
        FOREST: ';',
        FIELD: ',',
        BARRENS: '.',
        ROAD: '#',
        HOUSE: 'H',
        CAVE: 'V',
        TOWN: 'O',
        CITY: 'Y',
        OUTPOST: 'P',
        SHIP: 'W',
        BOREHOLE: 'B',
        BATTLEFIELD: 'F',
        SWAMP: 'M',
        CACHE: 'U',
        EXECUTIONER: 'X',
        SOUTH_RIDGE: SOUTH_RIDGE_TILE
    },
    TILE_PROBS: {},
    LANDMARKS: {},
    STICKINESS: 0.5, // 0 <= x <= 1
    LIGHT_RADIUS: 2,
    BASE_WATER: 10,
    MOVES_PER_FOOD: 2,
    MOVES_PER_WATER: 1,
    DEATH_COOLDOWN: 120,
    FIGHT_CHANCE: 0.20,
    BASE_HEALTH: 10,
    BASE_HIT_CHANCE: 0.8,
    MEAT_HEAL: 8,
    MEDS_HEAL: 20,
    HYPO_HEAL: 30,
    FIGHT_DELAY: 3, // At least three moves between fights
    NORTH: [0, -1],
    SOUTH: [0, 1],
    WEST: [-1, 0],
    EAST: [1, 0],
    Weapons: {
        'fists': {
            verb: _('punch'),
            type: 'unarmed',
            damage: 1,
            cooldown: 2
        },
        'bone spear': {
            verb: _('stab'),
            type: 'melee',
            damage: 2,
            cooldown: 2
        },
        'iron sword': {
            verb: _('swing'),
            type: 'melee',
            damage: 4,
            cooldown: 2
        },
        'steel sword': {
            verb: _('slash'),
            type: 'melee',
            damage: 6,
            cooldown: 2
        },
        'bayonet': {
            verb: _('thrust'),
            type: 'melee',
            damage: 8,
            cooldown: 2
        },
        'rifle': {
            verb: _('shoot'),
            type: 'ranged',
            damage: 5,
            cooldown: 1,
            cost: { 'bullets': 1 }
        },
        'laser rifle': {
            verb: _('blast'),
            type: 'ranged',
            damage: 8,
            cooldown: 1,
            cost: { 'energy cell': 1 }
        },
        'grenade': {
            verb: _('lob'),
            type: 'ranged',
            damage: 15,
            cooldown: 5,
            cost: { 'grenade': 1 }
        },
        'bolas': {
            verb: _('tangle'),
            type: 'ranged',
            damage: 'stun',
            cooldown: 15,
            cost: { 'bolas': 1 }
        },
        'plasma rifle': {
            verb: _('disintegrate'),
            type: 'ranged',
            damage: 12,
            cooldown: 1,
            cost: { 'energy cell': 1 }
        },
        'energy blade': {
            verb: _('slice'),
            type: 'melee',
            damage: 10,
            cooldown: 2
        },
        'disruptor': {
            verb: _('stun'),
            type: 'ranged',
            damage: 'stun',
            cooldown: 15
        }
    },
    name: 'World',
    options: {}, // Nothing for now
    init: function (options?) {
        this.options = $.extend(this.options, options);
        // Setup probabilities. Sum must equal 1.
        World.TILE_PROBS[World.TILE.FOREST] = 0.15;
        World.TILE_PROBS[World.TILE.FIELD] = 0.35;
        World.TILE_PROBS[World.TILE.BARRENS] = 0.5;
        // Setpiece definitions
        World.LANDMARKS[World.TILE.OUTPOST] = { num: 0, minRadius: 0, maxRadius: 0, scene: 'outpost', label: _('An&nbsp;Outpost') };
        World.LANDMARKS[World.TILE.IRON_MINE] = { num: 1, minRadius: 5, maxRadius: 5, scene: 'ironmine', label: _('Iron&nbsp;Mine') };
        World.LANDMARKS[World.TILE.COAL_MINE] = { num: 1, minRadius: 10, maxRadius: 10, scene: 'coalmine', label: _('Coal&nbsp;Mine') };
        World.LANDMARKS[World.TILE.SULPHUR_MINE] = { num: 1, minRadius: 20, maxRadius: 20, scene: 'sulphurmine', label: _('Sulphur&nbsp;Mine') };
        World.LANDMARKS[World.TILE.HOUSE] = { num: 10, minRadius: 0, maxRadius: World.RADIUS * 1.5, scene: 'house', label: _('An&nbsp;Old&nbsp;House') };
        World.LANDMARKS[World.TILE.CAVE] = { num: 5, minRadius: 3, maxRadius: 10, scene: 'cave', label: _('A&nbsp;Damp&nbsp;Cave') };
        World.LANDMARKS[World.TILE.TOWN] = { num: 10, minRadius: 10, maxRadius: 20, scene: 'town', label: _('An&nbsp;Abandoned&nbsp;Town') };
        World.LANDMARKS[World.TILE.CITY] = { num: 20, minRadius: 20, maxRadius: World.RADIUS * 1.5, scene: 'city', label: _('A&nbsp;Ruined&nbsp;City') };
        World.LANDMARKS[World.TILE.SHIP] = { num: 1, minRadius: 28, maxRadius: 28, scene: 'ship', label: _('A&nbsp;Crashed&nbsp;Starship') };
        World.LANDMARKS[World.TILE.BOREHOLE] = { num: 10, minRadius: 15, maxRadius: World.RADIUS * 1.5, scene: 'borehole', label: _('A&nbsp;Borehole') };
        World.LANDMARKS[World.TILE.BATTLEFIELD] = { num: 5, minRadius: 18, maxRadius: World.RADIUS * 1.5, scene: 'battlefield', label: _('A&nbsp;Battlefield') };
        World.LANDMARKS[World.TILE.SWAMP] = { num: 1, minRadius: 15, maxRadius: World.RADIUS * 1.5, scene: 'swamp', label: _('A&nbsp;Murky&nbsp;Swamp') };
        World.LANDMARKS[World.TILE.EXECUTIONER] = { num: 1, minRadius: 28, maxRadius: 28, scene: 'executioner', 'label': _('A&nbsp;Ravaged&nbsp;Battleship') };
        World.LANDMARKS[World.TILE.SOUTH_RIDGE] = { num: 1, scene: SOUTH_RIDGE_SITE, label: _('event.expedition.southRidge.title') };
        // Only add the cache if there is prestige data
        if ($SM.get('previous.stores')) {
            World.LANDMARKS[World.TILE.CACHE] = { num: 1, minRadius: 10, maxRadius: World.RADIUS * 1.5, scene: 'cache', label: _('A&nbsp;Destroyed&nbsp;Village') };
        }
        if (typeof $SM.get('features.location.world') == 'undefined') {
            $SM.set('features.location.world', true);
            $SM.set('features.executioner', true);
            $SM.setM('game.world', {
                map: World.generateMap(),
                mask: World.newMask()
            });
        }
        else if (!$SM.get('features.executioner')) {
            // Place the Executioner in previously generated maps that don't have it
            const map = $SM.get('game.world.map');
            const landmark = World.LANDMARKS[World.TILE.EXECUTIONER];
            for (let l = 0; l < landmark.num; l++) {
                World.placeLandmark(landmark.minRadius, landmark.maxRadius, World.TILE.EXECUTIONER, map);
            }
            $SM.set('game.world.map', map);
            $SM.set('features.executioner', true);
        }
        const map = $SM.get('game.world.map');
        if (addSouthRidgeLandmark(map, World.isTerrain)) $SM.set('game.world.map', map);
        // Create the World panel
        this.panel = $('<div>').attr('id', "worldPanel").addClass('location').appendTo('#outerSlider');
        // Create the shrink wrapper
        var outer = $('<div>').attr('id', 'worldOuter').appendTo(this.panel);
        // Create the bag panel
        $('<div>').attr('id', 'bagspace-world').append($('<div>')).appendTo(outer);
        $('<div>').attr('id', 'backpackTitle').appendTo(outer);
        $('<div>').attr('id', 'backpackSpace').appendTo(outer);
        $('<div>').attr('id', 'healthCounter').appendTo(outer);
        Engine.updateOuterSlider();
        // Map the ship and show compass tooltip
        World.ship = World.mapSearch(World.TILE.SHIP, $SM.get('game.world.map'), 1);
        World.dir = World.compassDir(World.ship[0]);
        // compass tooltip text
        Room.compassTooltip(World.dir);
        // Check if everything has been seen
        World.testMap();
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(World.handleStateUpdates);
    },
    clearDungeon: function () {
        Engine.event('progress', 'dungeon cleared');
        World.state.map[World.curPos[0]][World.curPos[1]] = World.TILE.OUTPOST;
        World.drawRoad();
    },
    drawRoad: function () {
        var findClosestRoad = function (startPos?) {
            // We'll search in a spiral to find the closest road tile
            // We spiral out along manhattan distance contour
            // lines to ensure we draw the shortest road possible.
            // No attempt is made to reduce the search space for
            // tiles outside the map.
            var searchX, searchY, dtmp, x = 0, y = 0, dx = 1, dy = -1;
            for (var i = 0; i < Math.pow(World.getDistance(startPos, World.VILLAGE_POS) + 2, 2); i++) {
                searchX = startPos[0] + x;
                searchY = startPos[1] + y;
                if (0 < searchX && searchX < World.RADIUS * 2 && 0 < searchY && searchY < World.RADIUS * 2) {
                    // check for road
                    var tile = World.state.map[searchX][searchY];
                    if (tile === World.TILE.ROAD ||
                        (tile === World.TILE.OUTPOST && !(x === 0 && y === 0)) || // outposts are connected to roads
                        tile === World.TILE.VILLAGE // all roads lead home
                    ) {
                        return [searchX, searchY];
                    }
                }
                if (x === 0 || y === 0) {
                    // Turn the corner
                    dtmp = dx;
                    dx = -dy;
                    dy = dtmp;
                }
                if (x === 0 && y <= 0) {
                    x++;
                }
                else {
                    x += dx;
                    y += dy;
                }
            }
            return World.VILLAGE_POS;
        };
        var closestRoad = findClosestRoad(World.curPos);
        var xDist = World.curPos[0] - closestRoad[0];
        var yDist = World.curPos[1] - closestRoad[1];
        var xDir = Math.abs(xDist) / xDist;
        var yDir = Math.abs(yDist) / yDist;
        var xIntersect, yIntersect;
        if (Math.abs(xDist) > Math.abs(yDist)) {
            xIntersect = closestRoad[0];
            yIntersect = closestRoad[1] + yDist;
        }
        else {
            xIntersect = closestRoad[0] + xDist;
            yIntersect = closestRoad[1];
        }
        for (var x = 0; x < Math.abs(xDist); x++) {
            if (World.isTerrain(World.state.map[closestRoad[0] + (xDir * x)][yIntersect])) {
                World.state.map[closestRoad[0] + (xDir * x)][yIntersect] = World.TILE.ROAD;
            }
        }
        for (var y = 0; y < Math.abs(yDist); y++) {
            if (World.isTerrain(World.state.map[xIntersect][closestRoad[1] + (yDir * y)])) {
                World.state.map[xIntersect][closestRoad[1] + (yDir * y)] = World.TILE.ROAD;
            }
        }
        World.drawMap();
    },
    updateSupplies: function () {
        var supplies = $('div#bagspace-world > div');
        if (!Path.outfit) {
            Path.outfit = {};
        }
        // Essential supplies remain visible at zero in the native map as well.
        const rations = Path.outfit['cured meat'] || 0;
        let water = supplies.children('#supply_water');
        if (!water.length) water = World.createItemDiv('water', World.water).prependTo(supplies);
        water.text(_('ui.native.outfit.waterAmount', World.water));
        let food = supplies.children('#supply_cured-meat');
        if (!food.length) food = World.createItemDiv('cured meat', rations).insertAfter(water);
        food.text(_('ui.native.world.readout', _('cured meat'), rations));
        var total = 0;
        for (var k in Path.outfit) {
            var num = Path.outfit[k];
            total += num * Path.getWeight(k);
            if (k === 'cured meat') continue;
            var item = $('div#supply_' + k.replace(' ', '-'), supplies);
            if (num > 0 && item.length === 0) {
                World.createItemDiv(k, num).appendTo(supplies);
            }
            else if (num > 0) {
                $('div#' + item.attr('id'), supplies).text(_(k) + ':' + num);
            }
            else {
                item.remove();
            }
        }
        // Update label
        var t = _("ui.native.outfit.backpack");
        if ($SM.get('stores.rucksack', true) > 0) {
            t = _('rucksack');
        }
        $('#backpackTitle').text(t);
        // Update bagspace
        $('#backpackSpace').text(_("ui.native.outfit.freeCapacity", Math.floor(Path.getCapacity() - total), Path.getCapacity()));
        Events.updateExpeditionStatus();
        Events.updateAttackButtons();
        Events.setHeal();
    },
    setWater: function (w?) {
        World.water = w;
        if (World.water > World.getMaxWater()) {
            World.water = World.getMaxWater();
        }
        World.updateSupplies();
    },
    setHp: function (hp?) {
        if (typeof hp == 'number' && !isNaN(hp)) {
            World.health = hp;
            if (World.health > World.getMaxHealth()) {
                World.health = World.getMaxHealth();
            }
            $('#healthCounter').text(_('hp: {0}/{1}', World.health, World.getMaxHealth()));
            Events.updateExpeditionStatus();
        }
    },
    createItemDiv: function (name?, num?) {
        var div = $('<div>').attr('id', 'supply_' + name.replace(' ', '-'))
            .addClass('supplyItem')
            .text(_("ui.native.world.readout", _(name), num));
        return div;
    },
    moveNorth: function () {
        Engine.log('North');
        if (World.curPos[1] > 0)
            World.move(World.NORTH);
    },
    moveSouth: function () {
        Engine.log('South');
        if (World.curPos[1] < World.RADIUS * 2)
            World.move(World.SOUTH);
    },
    moveWest: function () {
        Engine.log('West');
        if (World.curPos[0] > 0)
            World.move(World.WEST);
    },
    moveEast: function () {
        Engine.log('East');
        if (World.curPos[0] < World.RADIUS * 2)
            World.move(World.EAST);
    },
    move: function (direction?) {
        var oldTile = World.state.map[World.curPos[0]][World.curPos[1]];
        World.curPos[0] += direction[0];
        World.curPos[1] += direction[1];
        World.narrateMove(oldTile, World.state.map[World.curPos[0]][World.curPos[1]]);
        World.lightMap(World.curPos[0], World.curPos[1], World.state.mask);
        World.drawMap();
        World.doSpace();
        // play random footstep
        var randomFootstep = Math.floor(Math.random() * 5) + 1;
        AudioEngine.playSound(AudioLibrary['FOOTSTEPS_' + randomFootstep]);
        if (World.checkDanger()) {
            if (World.danger) {
                Notifications.warn(World, _("log.native.expedition.unsafe"));
            }
            else {
                Notifications.notify(World, _("log.native.expedition.safer"));
            }
        }
    },
    keyDown: function (event?) {
        switch (event.which) {
            case 38: // Up
            case 87:
                World.moveNorth();
                break;
            case 40: // Down
            case 83:
                World.moveSouth();
                break;
            case 37: // Left
            case 65:
                World.moveWest();
                break;
            case 39: // Right
            case 68:
                World.moveEast();
                break;
            default:
                break;
        }
    },
    swipeLeft: function (e?) {
        World.moveWest();
    },
    swipeRight: function (e?) {
        World.moveEast();
    },
    swipeUp: function (e?) {
        World.moveNorth();
    },
    swipeDown: function (e?) {
        World.moveSouth();
    },
    click: function (event?) {
        var map = $('#map'), bounds = map[0].getBoundingClientRect(),
        scaleX = bounds.width / map.outerWidth(), scaleY = bounds.height / map.outerHeight(),
        // measure clicks relative to the centre of the current location
        centreX = bounds.left + window.scrollX + map.width() * scaleX * World.curPos[0] / (World.RADIUS * 2), centreY = bounds.top + window.scrollY + map.height() * scaleY * World.curPos[1] / (World.RADIUS * 2), clickX = event.pageX - centreX, clickY = event.pageY - centreY;
        if (clickX > clickY && clickX < -clickY) {
            World.moveNorth();
        }
        if (clickX < clickY && clickX > -clickY) {
            World.moveSouth();
        }
        if (clickX < clickY && clickX < -clickY) {
            World.moveWest();
        }
        if (clickX > clickY && clickX > -clickY) {
            World.moveEast();
        }
    },
    checkDanger: function () {
        World.danger = typeof World.danger == 'undefined' ? false : World.danger;
        if (!World.danger) {
            if ($SM.get('stores["i armour"]', true) === 0 && World.getDistance() >= 8) {
                World.danger = true;
                return true;
            }
            if ($SM.get('stores["s armour"]', true) === 0 && World.getDistance() >= 18) {
                World.danger = true;
                return true;
            }
        }
        else {
            if (World.getDistance() < 8) {
                World.danger = false;
                return true;
            }
            // Preserve the original function-to-number comparison (NaN).
            if (Number(World.getDistance) < 18 && $SM.get('stores["i armour"]', true) > 0) {
                World.danger = false;
                return true;
            }
        }
        return false;
    },
    getSupplyStepInterval: function (supply: 'water' | 'rations'): number {
        return supply === 'water'
            ? World.MOVES_PER_WATER * ($SM.hasPerk('desert rat') ? 2 : 1)
            : World.MOVES_PER_FOOD * ($SM.hasPerk('slow metabolism') ? 2 : 1);
    },
    useSupplies: function () {
        World.foodMove++;
        World.waterMove++;
        // Food
        const usedRations = World.foodMove >= World.getSupplyStepInterval('rations');
        if (usedRations) {
            World.foodMove = 0;
            var num = Path.outfit['cured meat'];
            num--;
            if (num === 0) {
                Notifications.warn(World, _('the meat has run out'));
            }
            else if (num < 0) {
                // Starvation! Hooray!
                num = 0;
                if (!World.starvation) {
                    Notifications.warn(World, _("log.native.expedition.starvation"));
                    World.starvation = true;
                }
                else {
                    $SM.set('character.starved', $SM.get('character.starved', true));
                    $SM.add('character.starved', 1);
                    if ($SM.get('character.starved') >= 10 && !$SM.hasPerk('slow metabolism')) {
                        $SM.addPerk('slow metabolism');
                    }
                    World.die();
                    return false;
                }
            }
            else {
                World.starvation = false;
                World.setHp(World.health + World.meatHeal());
            }
            Path.outfit['cured meat'] = num;
        }
        // Water
        if (World.waterMove >= World.getSupplyStepInterval('water')) {
            World.waterMove = 0;
            var water = World.water;
            water--;
            if (water === 0) {
                Notifications.warn(World, _("log.native.expedition.waterEmpty"));
            }
            else if (water < 0) {
                water = 0;
                if (!World.thirst) {
                    Notifications.warn(World, _("log.native.expedition.thirst"));
                    World.thirst = true;
                }
                else {
                    $SM.set('character.dehydrated', $SM.get('character.dehydrated', true));
                    $SM.add('character.dehydrated', 1);
                    if ($SM.get('character.dehydrated') >= 10 && !$SM.hasPerk('desert rat')) {
                        $SM.addPerk('desert rat');
                    }
                    World.die();
                    return false;
                }
            }
            else {
                World.thirst = false;
            }
            World.setWater(water);
        }
        else if (usedRations) {
            World.updateSupplies();
        }
        return true;
    },
    meatHeal: function () {
        return World.MEAT_HEAL * ($SM.hasPerk('gastronome') ? 2 : 1);
    },
    medsHeal: function () {
        return World.MEDS_HEAL;
    },
    hypoHeal: () => World.HYPO_HEAL,
    checkFight: function () {
        World.fightMove = typeof World.fightMove == 'number' ? World.fightMove : 0;
        World.fightMove++;
        if (World.fightMove > World.FIGHT_DELAY) {
            var chance = World.FIGHT_CHANCE;
            chance *= $SM.hasPerk('stealthy') ? 0.5 : 1;
            if (Math.random() < chance) {
                World.fightMove = 0;
                Events.triggerFight();
            }
        }
    },
    doSpace: function () {
        var curTile = World.state.map[World.curPos[0]][World.curPos[1]];
        if (curTile == World.TILE.VILLAGE) {
            World.goHome();
        }
        else if (curTile === World.TILE.SOUTH_RIDGE) {
            Events.startEvent(Events.Setpieces[SOUTH_RIDGE_SITE], { startScene: southRidgeEntry(World.state) });
        }
        else if (curTile === World.TILE.EXECUTIONER) {
            const scene = World.state.executioner ? 'executioner-antechamber' : 'executioner-intro';
            const sceneData = Events.Executioner[scene];
            Events.startEvent(sceneData);
        }
        else if (typeof World.LANDMARKS[curTile] != 'undefined') {
            if (curTile != World.TILE.OUTPOST || !World.outpostUsed()) {
                Events.startEvent(Events.Setpieces[World.LANDMARKS[curTile].scene]);
            }
        }
        else {
            if (World.useSupplies()) {
                World.checkFight();
            }
        }
    },
    getDistance: function (from?, to?) {
        from = from || World.curPos;
        to = to || World.VILLAGE_POS;
        return Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]);
    },
    getTerrain: function () {
        return World.state.map[World.curPos[0]][World.curPos[1]];
    },
    getDamage: function (thing?) {
        return World.Weapons[thing].damage;
    },
    narrateMove: function (oldTile?, newTile?) {
        var msg = null;
        switch (oldTile) {
            case World.TILE.FOREST:
                switch (newTile) {
                    case World.TILE.FIELD:
                        msg = _("log.native.terrain.woodlandToGrassland");
                        break;
                    case World.TILE.BARRENS:
                        msg = _("log.native.terrain.woodlandToBarrens");
                        break;
                }
                break;
            case World.TILE.FIELD:
                switch (newTile) {
                    case World.TILE.FOREST:
                        msg = _("log.native.terrain.grasslandToWoodland");
                        break;
                    case World.TILE.BARRENS:
                        msg = _("log.native.terrain.grasslandToBarrens");
                        break;
                }
                break;
            case World.TILE.BARRENS:
                switch (newTile) {
                    case World.TILE.FIELD:
                        msg = _("log.native.terrain.barrensToGrassland");
                        break;
                    case World.TILE.FOREST:
                        msg = _("log.native.terrain.barrensToWoodland");
                        break;
                }
                break;
        }
        if (msg != null) {
            Notifications.notify(World, msg);
        }
    },
    newMask: function () {
        var mask = new Array(World.RADIUS * 2 + 1);
        for (var i = 0; i <= World.RADIUS * 2; i++) {
            mask[i] = new Array(World.RADIUS * 2 + 1);
        }
        World.lightMap(World.RADIUS, World.RADIUS, mask);
        return mask;
    },
    lightMap: function (x?, y?, mask?) {
        var r = World.LIGHT_RADIUS;
        r *= $SM.hasPerk('scout') ? 2 : 1;
        World.uncoverMap(x, y, r, mask);
        return mask;
    },
    uncoverMap: function (x?, y?, r?, mask?) {
        mask[x][y] = true;
        for (var i = -r; i <= r; i++) {
            for (var j = -r + Math.abs(i); j <= r - Math.abs(i); j++) {
                if (y + j >= 0 && y + j <= World.RADIUS * 2 &&
                    x + i <= World.RADIUS * 2 &&
                    x + i >= 0) {
                    mask[x + i][y + j] = true;
                }
            }
        }
    },
    testMap: function () {
        if (!World.seenAll) {
            var dark;
            var mask = $SM.get('game.world.mask');
            loop: for (var i = 0; i < mask.length; i++) {
                for (var j = 0; j < mask[i].length; j++) {
                    if (!mask[i][j]) {
                        dark = true;
                        break loop;
                    }
                }
            }
            World.seenAll = !dark;
        }
    },
    applyMap: function () {
        if (!World.seenAll) {
            var x, y, mask = $SM.get('game.world.mask');
            do {
                x = Math.floor(Math.random() * (World.RADIUS * 2 + 1));
                y = Math.floor(Math.random() * (World.RADIUS * 2 + 1));
            } while (mask[x][y]);
            World.uncoverMap(x, y, 5, mask);
        }
        World.testMap();
    },
    generateMap: function () {
        var map = new Array(World.RADIUS * 2 + 1);
        for (var i = 0; i <= World.RADIUS * 2; i++) {
            map[i] = new Array(World.RADIUS * 2 + 1);
        }
        // The Village is always at the exact center
        // Spiral out from there
        map[World.RADIUS][World.RADIUS] = World.TILE.VILLAGE;
        for (var r = 1; r <= World.RADIUS; r++) {
            for (var t = 0; t < r * 8; t++) {
                var x, y;
                if (t < 2 * r) {
                    x = World.RADIUS - r + t;
                    y = World.RADIUS - r;
                }
                else if (t < 4 * r) {
                    x = World.RADIUS + r;
                    y = World.RADIUS - (3 * r) + t;
                }
                else if (t < 6 * r) {
                    x = World.RADIUS + (5 * r) - t;
                    y = World.RADIUS + r;
                }
                else {
                    x = World.RADIUS - r;
                    y = World.RADIUS + (7 * r) - t;
                }
                map[x][y] = World.chooseTile(x, y, map);
            }
        }
        // Place landmarks
        for (var k in World.LANDMARKS) {
            if (k === World.TILE.SOUTH_RIDGE) continue;
            var landmark = World.LANDMARKS[k];
            for (var l = 0; l < landmark.num; l++) {
                var pos = World.placeLandmark(landmark.minRadius, landmark.maxRadius, k, map);
            }
        }
        addSouthRidgeLandmark(map, World.isTerrain);
        return map;
    },
    mapSearch: function (target?, map?, required?) {
        var max = World.LANDMARKS[target].num;
        if (!max) {
            // this restrict the research to numerable landmarks
            return null;
        }
        // restrict research if only a fixed number (usually 1) is required
        max = (required) ? Math.min(required, max) : max;
        var index = 0;
        var targets = [];
        search: // label for coordinate research
         for (var i = 0; i <= World.RADIUS * 2; i++) {
            for (var j = 0; j <= World.RADIUS * 2; j++) {
                if (map[i][j].charAt(0) === target) {
                    // search result is stored as an object;
                    // items are listed as they appear in the map, tl-br
                    // each item has relative coordinates and a compass-type direction
                    targets[index] = {
                        x: i - World.RADIUS,
                        y: j - World.RADIUS,
                    };
                    index++;
                    if (index === max) {
                        // optimisation: stop the research if maximum number of items has been reached
                        break search;
                    }
                }
            }
        }
        return targets;
    },
    compassDir: function (pos?) {
        var dir = '';
        var horz = pos.x < 0 ? 'west' : 'east';
        var vert = pos.y < 0 ? 'north' : 'south';
        if (Math.abs(pos.x) / 2 > Math.abs(pos.y)) {
            dir = horz;
        }
        else if (Math.abs(pos.y) / 2 > Math.abs(pos.x)) {
            dir = vert;
        }
        else {
            dir = vert + horz;
        }
        return dir;
    },
    placeLandmark: function (minRadius?, maxRadius?, landmark?, map?) {
        var x = World.RADIUS, y = World.RADIUS;
        while (!World.isTerrain(map[x][y])) {
            var r = Math.floor(Math.random() * (maxRadius - minRadius)) + minRadius;
            var xDist = Math.floor(Math.random() * r);
            var yDist = r - xDist;
            if (Math.random() < 0.5)
                xDist = -xDist;
            if (Math.random() < 0.5)
                yDist = -yDist;
            x = World.RADIUS + xDist;
            if (x < 0)
                x = 0;
            if (x > World.RADIUS * 2)
                x = World.RADIUS * 2;
            y = World.RADIUS + yDist;
            if (y < 0)
                y = 0;
            if (y > World.RADIUS * 2)
                y = World.RADIUS * 2;
        }
        map[x][y] = landmark;
        return [x, y];
    },
    isTerrain: function (tile?) {
        return tile == World.TILE.FOREST || tile == World.TILE.FIELD || tile == World.TILE.BARRENS;
    },
    chooseTile: function (x?, y?, map?) {
        var adjacent = [
            y > 0 ? map[x][y - 1] : null,
            y < World.RADIUS * 2 ? map[x][y + 1] : null,
            x < World.RADIUS * 2 ? map[x + 1][y] : null,
            x > 0 ? map[x - 1][y] : null
        ];
        var chances = {};
        var nonSticky = 1;
        var cur;
        for (var i in adjacent) {
            if (adjacent[i] == World.TILE.VILLAGE) {
                // Village must be in a forest to maintain thematic consistency, yo.
                return World.TILE.FOREST;
            }
            else if (typeof adjacent[i] == 'string') {
                cur = chances[adjacent[i]];
                cur = typeof cur == 'number' ? cur : 0;
                chances[adjacent[i]] = cur + World.STICKINESS;
                nonSticky -= World.STICKINESS;
            }
        }
        for (var t in World.TILE) {
            var tile = World.TILE[t];
            if (World.isTerrain(tile)) {
                cur = chances[tile];
                cur = typeof cur == 'number' ? cur : 0;
                cur += World.TILE_PROBS[tile] * nonSticky;
                chances[tile] = cur;
            }
        }
        var list = [];
        for (var j in chances) {
            list.push(chances[j] + '' + j);
        }
        list.sort(function (a?, b?) {
            var n1 = parseFloat(a.substring(0, a.length - 1));
            var n2 = parseFloat(b.substring(0, b.length - 1));
            return n2 - n1;
        });
        var c = 0;
        var r = Math.random();
        for (var l in list) {
            var prob = list[l];
            c += parseFloat(prob.substring(0, prob.length - 1));
            if (r < c) {
                return prob.charAt(prob.length - 1);
            }
        }
        return World.TILE.BARRENS;
    },
    markVisited: function (x?, y?) {
        World.state.map[x][y] = World.state.map[x][y] + '!';
    },
    drawMap: function () {
        var map = $('#map');
        if (map.length === 0) {
            map = $('<div>').attr('id', 'map').appendTo('#worldOuter');
            // register click handler
            map.click(World.click);
        }
        var mapString = "";
        for (var j = 0; j <= World.RADIUS * 2; j++) {
            for (var i = 0; i <= World.RADIUS * 2; i++) {
                var ttClass = "";
                if (i > World.RADIUS) {
                    ttClass += " left";
                }
                else {
                    ttClass += " right";
                }
                if (j > World.RADIUS) {
                    ttClass += " top";
                }
                else {
                    ttClass += " bottom";
                }
                if (World.curPos[0] == i && World.curPos[1] == j) {
                    const player = _("ui.native.world.wanderer");
                    const used = World.state.map[i][j] === World.TILE.OUTPOST && World.outpostUsed(i, j);
                    const label = used ? _("ui.map.hover", player, _("ui.map.outpost.used")) : player;
                    mapString += '<span class="landmark">@<div class="tooltip ' + ttClass + '">' + label + '</div></span>';
                }
                else if (World.state.mask[i][j]) {
                    var c = World.state.map[i][j];
                    switch (c) {
                        case World.TILE.VILLAGE:
                            mapString += '<span class="landmark">' + c + '<div class="tooltip' + ttClass + '">' + _('The&nbsp;Village') + '</div></span>';
                            break;
                        default:
                            if (typeof World.LANDMARKS[c] != 'undefined') {
                                const used = c === World.TILE.OUTPOST && World.outpostUsed(i, j);
                                const label = used ? _("ui.map.outpost.used") : World.LANDMARKS[c].label;
                                mapString += '<span class="landmark"' + (used ? ' data-used-outpost' : '') + '>' + c + '<div class="tooltip' + ttClass + '">' + label + '</div></span>';
                            }
                            else {
                                if (c.length > 1) {
                                    c = c[0];
                                }
                                mapString += c;
                            }
                            break;
                    }
                }
                else {
                    mapString += '&nbsp;';
                }
            }
            mapString += '<br/>';
        }
        map.html(mapString);
    },
    die: function (waitForConfirmation = false) {
        if (!World.dead || waitForConfirmation) {
            const lost = waitForConfirmation ? undefined : carriedItems(Path.outfit);
            if (lost && Engine.activeModule === World && World.water > 0) lost.water = World.water;
            World.dead = true;
            Engine.log('player death');
            Engine.event('game event', 'death');
            Engine.keyLock = true;
            // Discard any world changes as soon as defeat is settled.
            if (!waitForConfirmation) Notifications.warn(World, _('the world fades', World.DEATH_COOLDOWN));
            World.state = null;
            World.departureOutfit = undefined;
            Path.outfit = {};
            $SM.remove('outfit');
            AudioEngine.playSound(AudioLibrary.DEATH);
            if (lost) {
                World.returnAfterDeath();
                reportExpeditionDeath(lost);
            }
        }
    },
    returnAfterDeath: function (confirmed = false) {
        Engine.keyLock = true;
        Engine.tabNavigation = false;
        const arrive = () => {
            Room.onArrival();
            if (confirmed) Notifications.warn(Room, _('the world fades', World.DEATH_COOLDOWN));
            $('#outerSlider').animate({ opacity: '1' }, confirmed ? 220 : 600, 'linear');
            const embark = $('#embarkButton');
            if (embark.length) Button.cooldown(embark);
            Engine.keyLock = false;
            Engine.tabNavigation = true;
        };
        const moveToRoom = () => {
            $('#outerSlider, #locationSlider').css('left', '0px');
            $('#storesContainer').css({ 'top': '0px', 'right': '0px' });
            Engine.activeModule = Room;
            $('div.headerButton').removeClass('selected');
            Room.tab.addClass('selected');
            if (confirmed) arrive();
            else Engine.setTimeout(arrive, 2000, true);
        };
        const slider = $('#outerSlider');
        if (confirmed) {
            slider.stop(true, false).css('opacity', 0);
            moveToRoom();
        } else slider.animate({ opacity: '0' }, 600, 'linear', moveToRoom);
    },
    goHome: function () {
        if (!World.state || World.dead) return;
        // Home safe! Commit the changes.
        $SM.setM('game.world', World.state);
        World.testMap();
        if (World.state.sulphurmine && $SM.get('game.buildings["sulphur mine"]', true) === 0) {
            $SM.add('game.buildings["sulphur mine"]', 1);
            Engine.event('progress', 'sulphur mine');
        }
        if (World.state.ironmine && $SM.get('game.buildings["iron mine"]', true) === 0) {
            $SM.add('game.buildings["iron mine"]', 1);
            Engine.event('progress', 'iron mine');
        }
        if (World.state.coalmine && $SM.get('game.buildings["coal mine"]', true) === 0) {
            $SM.add('game.buildings["coal mine"]', 1);
            Engine.event('progress', 'coal mine');
        }
        if (World.state.ship && !$SM.get('features.location.spaceShip')) {
            Ship.init();
            Engine.event('progress', 'ship');
        }
        if (World.state.executioner && !$SM.get('features.location.fabricator')) {
            Fabricator.init();
            Notifications.notify(null, _('builder knows the strange device when she sees it. takes it for herself real quick. doesn’t ask where it came from.'));
            Engine.event('progress', 'fabricator');
        }
        const returned = World.redeemBlueprints();
        World.state = null;
        if (Path.outfit['cured meat'] > 0) {
            Button.setDisabled($('#embarkButton'), false);
        }
        Object.assign(returned, World.returnOutfit());
        $('#outerSlider').animate({ left: '0px' }, 300);
        Engine.activeModule = Path;
        Path.onArrival();
        Engine.restoreNavigation = true;
        const departure = World.departureOutfit;
        World.departureOutfit = undefined;
        reportExpeditionReturn(departure, returned);
    },
    redeemBlueprints: () => {
        let redeemed = false;
        const unlocked: ResourceMap = Object.create(null);
        const redeem = (blueprint?, item?) => {
            if (Path.outfit[blueprint]) {
                const key = `character.blueprints['${item}']`;
                if (!$SM.get(key)) unlocked[blueprint] = 1;
                $SM.set(key, true);
                delete Path.outfit[blueprint];
                redeemed = true;
            }
        };
        redeem('hypo blueprint', 'hypo');
        redeem('kinetic armour blueprint', 'kinetic armour');
        redeem('disruptor blueprint', 'disruptor');
        redeem('plasma rifle blueprint', 'plasma rifle');
        redeem('stim blueprint', 'stim');
        redeem('glowstone blueprint', 'glowstone');
        if (redeemed) {
            Notifications.notify(null, _('blueprints feed into the fabricator data port. possibilities grow.'));
        }
        return unlocked;
    },
    returnOutfit: () => {
        const returned: ResourceMap = Object.create(null);
        for (var k in Path.outfit) {
            const before = State.stores?.[k] ?? 0;
            $SM.add('stores["' + k + '"]', Path.outfit[k]);
            const credited = (State.stores?.[k] ?? 0) - before;
            if (Number.isFinite(credited) && credited > 0) returned[k] = credited;
            if (World.leaveItAtHome(k)) {
                Path.outfit[k] = 0;
            }
        }
        return returned;
    },
    leaveItAtHome: function (thing?) {
        return thing != 'cured meat' && thing != 'bullets' && thing != 'energy cell' &&
            thing != 'charm' && thing != 'medicine' && thing != 'stim' && thing != 'hypo' &&
            typeof World.Weapons[thing] == 'undefined' && typeof Room.Craftables[thing] == 'undefined';
    },
    getMaxHealth: function () {
        if ($SM.get('stores["kinetic armour"]', true) > 0) {
            return World.BASE_HEALTH + 75;
        }
        else if ($SM.get('stores["s armour"]', true) > 0) {
            return World.BASE_HEALTH + 35;
        }
        else if ($SM.get('stores["i armour"]', true) > 0) {
            return World.BASE_HEALTH + 15;
        }
        else if ($SM.get('stores["l armour"]', true) > 0) {
            return World.BASE_HEALTH + 5;
        }
        return World.BASE_HEALTH;
    },
    getHitChance: function () {
        if ($SM.hasPerk('precise')) {
            return World.BASE_HIT_CHANCE + 0.1;
        }
        return World.BASE_HIT_CHANCE;
    },
    getMaxWater: function () {
        if ($SM.get('stores["fluid recycler"]', true) > 0) {
            return World.BASE_WATER + 100;
        }
        else if ($SM.get('stores["water tank"]', true) > 0) {
            return World.BASE_WATER + 50;
        }
        else if ($SM.get('stores.cask', true) > 0) {
            return World.BASE_WATER + 20;
        }
        else if ($SM.get('stores.waterskin', true) > 0) {
            return World.BASE_WATER + 10;
        }
        return World.BASE_WATER;
    },
    outpostUsed: function (x?, y?) {
        x = typeof x == 'number' ? x : World.curPos[0];
        y = typeof y == 'number' ? y : World.curPos[1];
        return World.usedOutposts?.[x + ',' + y] === true;
    },
    useOutpost: function () {
        Notifications.notify(null, _("log.native.expedition.waterRefilled"));
        World.setWater(World.getMaxWater());
        // Mark this outpost as used
        World.usedOutposts[World.curPos[0] + ',' + World.curPos[1]] = true;
        World.drawMap();
    },
    onArrival: function () {
        Engine.tabNavigation = false;
        // Clear the embark cooldown
        Button.clearCooldown($('#embarkButton'));
        Engine.keyLock = false;
        // Explore in a temporary world-state. We'll commit the changes if you return home safe.
        World.departureOutfit = undefined;
        World.state = $.extend(true, {}, $SM.get('game.world'));
        World.setWater(World.getMaxWater());
        World.setHp(World.getMaxHealth());
        World.foodMove = 0;
        World.waterMove = 0;
        World.starvation = false;
        World.thirst = false;
        World.usedOutposts = {};
        World.curPos = World.copyPos(World.VILLAGE_POS);
        World.drawMap();
        World.setTitle();
        AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_WORLD);
        World.dead = false;
        $('div#bagspace-world > div').empty();
        World.updateSupplies();
        $('#bagspace-world').width($('#map').width());
    },
    setTitle: function () {
        document.title = _("ui.native.title.barrenWorld");
    },
    copyPos: function (pos?) {
        return [pos[0], pos[1]];
    },
    handleStateUpdates: function (e?) {
    }
};
// ── Original MPL-2.0 source: script/path.js ──
var Path = {
    tab: undefined,
    outfit: undefined,
    panel: undefined,
    DEFAULT_BAG_SPACE: 10,
    _STORES_OFFSET: 0,
    // Everything not in this list weighs 1
    Weight: {
        'bone spear': 2,
        'iron sword': 3,
        'steel sword': 5,
        'rifle': 5,
        'bullets': 0.1,
        'energy cell': 0.2,
        'laser rifle': 5,
        'plasma rifle': 5,
        'bolas': 0.5,
    },
    name: 'Path',
    options: {}, // Nuthin'
    init: function (options?) {
        this.options = $.extend(this.options, options);
        // Init the World
        World.init();
        // Create the path tab
        this.tab = Header.addLocation(_("ui.native.title.cityMap"), "path", Path);
        // Create the Path panel
        this.panel = $('<div>').attr('id', "pathPanel")
            .addClass('location')
            .appendTo('div#locationSlider');
        this.scroller = $('<div>').attr('id', 'pathScroller').appendTo(this.panel);
        // Add the outfitting area
        var outfitting = $('<div>').attr({ 'id': 'outfitting', 'data-legend': _("ui.native.outfit.supplies") }).appendTo(this.scroller);
        $('<div>').attr('id', 'bagspace').appendTo(outfitting);
        $('<div>').attr({ id: 'outfitList', tabindex: 0, role: 'region', 'aria-label': _('ui.native.outfit.supplies') }).appendTo(outfitting);
        // Add the embark button
        new Button.Button({
            id: 'embarkButton',
            text: _('ui.action.depart'),
            click: Path.embark,
            width: '80px',
            cooldown: World.DEATH_COOLDOWN
        }).appendTo(this.scroller);
        Path.outfit = $SM.get('outfit');
        Engine.updateSlider();
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(Path.handleStateUpdates);
    },
    openPath: function () {
        Path.init();
        Engine.event('progress', 'path');
        Notifications.notify(Room, _('the compass points ' + World.dir));
    },
    getWeight: function (thing?) {
        var w = Path.Weight[thing];
        if (typeof w != 'number')
            w = 1;
        return w;
    },
    getCapacity: function () {
        if ($SM.get('stores["cargo drone"]', true) > 0) {
            return Path.DEFAULT_BAG_SPACE + 100;
        }
        else if ($SM.get('stores.convoy', true) > 0) {
            return Path.DEFAULT_BAG_SPACE + 60;
        }
        else if ($SM.get('stores.wagon', true) > 0) {
            return Path.DEFAULT_BAG_SPACE + 30;
        }
        else if ($SM.get('stores.rucksack', true) > 0) {
            return Path.DEFAULT_BAG_SPACE + 10;
        }
        return Path.DEFAULT_BAG_SPACE;
    },
    getFreeSpace: function () {
        var num = 0;
        if (Path.outfit) {
            for (var k in Path.outfit) {
                var n = Path.outfit[k];
                if (isNaN(n)) {
                    // No idea how this happens, but I will fix it here!
                    Path.outfit[k] = n = 0;
                }
                num += n * Path.getWeight(k);
            }
        }
        return Path.getCapacity() - num;
    },
    updatePerks: function (ignoreStores?) {
        if ($SM.get('character.perks')) {
            var perks = $('#perks');
            var needsAppend = false;
            if (perks.length === 0) {
                needsAppend = true;
                perks = $('<div>').attr({ 'id': 'perks', 'data-legend': _("ui.native.outfit.perks") });
            }
            for (var k in $SM.get('character.perks')) {
                var id = 'perk_' + k.replace(' ', '-');
                var r = $('#' + id);
                if ($SM.get('character.perks["' + k + '"]') && r.length === 0) {
                    r = $('<div>').attr('id', id).addClass('perkRow').appendTo(perks);
                    $('<div>').addClass('row_key').text(_(k)).appendTo(r);
                    $('<div>').addClass('tooltip bottom right').text(Engine.Perks[k].desc).appendTo(r);
                }
            }
            if (needsAppend && perks.children().length > 0) {
                perks.prependTo(Path.panel);
            }
            if (!ignoreStores && Engine.activeModule === Path) {
                $('#storesContainer').css({ top: perks.height() + 26 + Path._STORES_OFFSET + 'px' });
            }
        }
    },
    updateOutfitting: function () {
        var outfit = $('#outfitList');
        if (!Path.outfit) {
            Path.outfit = {};
        }
        // Add the armour row
        var armour = _("ui.native.outfit.noArmor");
        if ($SM.get('stores["kinetic armour"]', true) > 0)
            armour = _("kinetic armour");
        else if ($SM.get('stores["s armour"]', true) > 0)
            armour = _("s armour");
        else if ($SM.get('stores["i armour"]', true) > 0)
            armour = _("i armour");
        else if ($SM.get('stores["l armour"]', true) > 0)
            armour = _("l armour");
        var aRow = $('#armourRow');
        if (aRow.length === 0) {
            aRow = $('<div>').attr('id', 'armourRow').addClass('outfitRow').prependTo(outfit);
            $('<div>').addClass('row_key').text(_("ui.native.outfit.armor")).appendTo(aRow);
            $('<div>').addClass('row_val').text(armour).appendTo(aRow);
            $('<div>').addClass('clear').appendTo(aRow);
        }
        else {
            $('.row_val', aRow).text(armour);
        }
        // Add the water row
        var wRow = $('#waterRow');
        if (wRow.length === 0) {
            wRow = $('<div>').attr('id', 'waterRow').addClass('outfitRow').insertAfter(aRow);
            $('<div>').addClass('row_key').text(_("ui.native.outfit.water")).appendTo(wRow);
            $('<div>').addClass('row_val').text(World.getMaxWater()).appendTo(wRow);
            $('<div>').addClass('clear').appendTo(wRow);
        }
        else {
            $('.row_val', wRow).text(World.getMaxWater());
        }
        var space = Path.getFreeSpace();
        var currentBagCapacity = 0;
        // Add the non-craftables to the craftables
        var carryable = $.extend({
            'cured meat': { type: 'tool', desc: _('ui.native.outfit.heals', World.MEAT_HEAL) },
            'bullets': { type: 'tool', desc: _("ui.native.outfit.rifleAmmo") },
            'grenade': { type: 'weapon' },
            'bolas': { type: 'weapon' },
            'laser rifle': { type: 'weapon' },
            'energy cell': { type: 'tool', desc: _("ui.native.outfit.redGlow") },
            'bayonet': { type: 'weapon' },
            'charm': { type: 'tool' },
            'alien alloy': { type: 'tool' },
            'medicine': { type: 'tool', desc: _('ui.native.outfit.heals', World.MEDS_HEAL) }
        }, Room.Craftables, Fabricator.Craftables);
        for (var k in carryable) {
            var lk = _(k);
            var store = carryable[k];
            var have = $SM.get('stores["' + k + '"]');
            var num = Path.outfit[k];
            num = typeof num == 'number' ? num : 0;
            if (have !== undefined) {
                if (have < num) {
                    num = have;
                }
                $SM.set(k, num, true);
            }
            var row = $('div#outfit_row_' + k.replace(' ', '-'), outfit);
            if ((store.type == 'tool' || store.type == 'weapon') && have > 0) {
                currentBagCapacity += num * Path.getWeight(k);
                if (row.length === 0) {
                    row = Path.createOutfittingRow(k, num, store);
                    var curPrev = null;
                    outfit.children().each(function (i?) {
                        var child = $(this);
                        if (child.attr('id').indexOf('outfit_row_') === 0) {
                            var cName = child.children('.row_key').text();
                            if (cName < lk) {
                                curPrev = child.attr('id');
                            }
                        }
                    });
                    if (curPrev == null) {
                        row.insertAfter(wRow);
                    }
                    else {
                        row.insertAfter(outfit.find('#' + curPrev));
                    }
                }
                else {
                    var numAvailable = have - num;
                    row.children('.row_val').children('span').text(num);
                    row.children('.outfitRemaining').text(_('ui.native.outfit.stockRemaining', numAvailable));
                    row.find('.tooltip .numAvailable').text(numAvailable);
                }
                if (num === 0) {
                    $('.dnBtn', row).addClass('disabled');
                    $('.dnManyBtn', row).addClass('disabled');
                }
                else {
                    $('.dnBtn', row).removeClass('disabled');
                    $('.dnManyBtn', row).removeClass('disabled');
                }
                if (num == have || space < Path.getWeight(k)) {
                    $('.upBtn', row).addClass('disabled');
                    $('.upManyBtn', row).addClass('disabled');
                }
                else {
                    $('.upBtn', row).removeClass('disabled');
                    $('.upManyBtn', row).removeClass('disabled');
                }
            }
            else if (have === 0 && row.length > 0) {
                row.remove();
            }
        }
        Path.updateBagSpace(currentBagCapacity);
    },
    updateBagSpace: function (currentBagCapacity?) {
        // Update bagspace
        $('#bagspace').text(_("ui.native.outfit.freeCapacity", Math.floor(Path.getCapacity() - currentBagCapacity), Path.getCapacity()));
        if (Path.outfit['cured meat'] > 0) {
            Button.setDisabled($('#embarkButton'), false);
        }
        else {
            Button.setDisabled($('#embarkButton'), true);
        }
    },
    createOutfittingRow: function (key?, num?, store?) {
        if (!store.name)
            store.name = _(key);
        var row = $('<div>').attr('id', 'outfit_row_' + key.replace(' ', '-')).addClass('outfitRow').attr('key', key);
        $('<div>').addClass('row_key').text(store.name).appendTo(row);
        var val = $('<div>').addClass('row_val').appendTo(row);
        $('<span>').text(num).appendTo(val);
        $('<div>').addClass('upBtn').appendTo(val).click([1], Path.increaseSupply);
        $('<div>').addClass('dnBtn').appendTo(val).click([1], Path.decreaseSupply);
        $('<div>').addClass('upManyBtn').appendTo(val).click([10], Path.increaseSupply);
        $('<div>').addClass('dnManyBtn').appendTo(val).click([10], Path.decreaseSupply);
        $('<div>').addClass('clear').appendTo(row);
        var numAvailable = $SM.get('stores["' + key + '"]', true) - num;
        $('<div>').addClass('outfitRemaining').text(_('ui.native.outfit.stockRemaining', numAvailable)).appendTo(row);
        var tt = $('<div>').addClass('tooltip bottom right').appendTo(row);
        if (store.type == 'weapon') {
            $('<div>').addClass('row_key').text(_("ui.native.outfit.damage")).appendTo(tt);
            $('<div>').addClass('row_val').text(World.getDamage(key)).appendTo(tt);
        }
        else if (store.type == 'tool' && store.desc != "undefined") {
            $('<div>').addClass('row_key').text(store.desc).appendTo(tt);
        }
        $('<div>').addClass('row_key').text(_("ui.native.outfit.weight")).appendTo(tt);
        $('<div>').addClass('row_val').text(Path.getWeight(key)).appendTo(tt);
        $('<div>').addClass('row_key').text(_("ui.native.outfit.available")).appendTo(tt);
        $('<div>').addClass('row_val').addClass('numAvailable').text(numAvailable).appendTo(tt);
        return row;
    },
    increaseSupply: function (btn?) {
        var supply = $(this).closest('.outfitRow').attr('key');
        Engine.log('increasing ' + supply + ' by up to ' + btn.data);
        var cur = Path.outfit[supply];
        cur = typeof cur == 'number' ? cur : 0;
        if (Path.getFreeSpace() >= Path.getWeight(supply) && cur < $SM.get('stores["' + supply + '"]', true)) {
            var maxExtraByWeight = Math.floor(Path.getFreeSpace() / Path.getWeight(supply));
            var maxExtraByStore = $SM.get('stores["' + supply + '"]', true) - cur;
            Path.outfit[supply] = cur + Math.min(btn.data, maxExtraByWeight, maxExtraByStore);
            $SM.set('outfit[' + supply + ']', Path.outfit[supply]);
            Path.updateOutfitting();
        }
        else recordButtonResult(btn.originalEvent, false);
    },
    decreaseSupply: function (btn?) {
        var supply = $(this).closest('.outfitRow').attr('key');
        Engine.log('decreasing ' + supply + ' by up to ' + btn.data);
        var cur = Path.outfit[supply];
        cur = typeof cur == 'number' ? cur : 0;
        if (cur > 0) {
            Path.outfit[supply] = Math.max(0, cur - btn.data);
            $SM.set('outfit[' + supply + ']', Path.outfit[supply]);
            Path.updateOutfitting();
        }
        else recordButtonResult(btn.originalEvent, false);
    },
    onArrival: function (transition_diff?) {
        Path.setTitle();
        Path.updateOutfitting();
        Path.updatePerks(true);
        AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_DUSTY_PATH);
        Engine.moveStoresView($('#perks'), transition_diff);
    },
    setTitle: function () {
        document.title = _("ui.native.title.cityMap");
    },
    embark: function () {
        const departure = carriedItems(Path.outfit);
        for (var k in Path.outfit) {
            $SM.add('stores["' + k + '"]', -Path.outfit[k]);
        }
        World.onArrival();
        World.departureOutfit = departure;
        $('#outerSlider').animate({ left: '-700px' }, 300);
        Engine.activeModule = World;
        AudioEngine.playSound(AudioLibrary.EMBARK);
        options.onPlayerAction?.('expedition-start');
    },
    handleStateUpdates: function (e?) {
        if (e.category == 'character' && e.stateName.indexOf('character.perks') === 0 && Engine.activeModule == Path) {
            Path.updatePerks();
        }
        else if ((e.category === 'income' || e.category === 'stores') && Engine.activeModule === Path) {
            Path.updateOutfitting();
        }
    }
};
// ── Original MPL-2.0 source: script/ship.js ──
/**
 * Module that registers the starship!
 */
var Ship = {
    tab: undefined,
    panel: undefined,
    LIFTOFF_COOLDOWN: 120,
    ALLOY_PER_HULL: 1,
    ALLOY_PER_THRUSTER: 1,
    BASE_HULL: 0,
    BASE_THRUSTERS: 1,
    name: _("Ship"),
    init: function (options?) {
        this.options = $.extend(this.options, options);
        if (!$SM.get('features.location.spaceShip')) {
            $SM.set('features.location.spaceShip', true);
            $SM.setM('game.spaceShip', {
                hull: Ship.BASE_HULL,
                thrusters: Ship.BASE_THRUSTERS
            });
        }
        // Create the Ship tab
        this.tab = Header.addLocation(_("An Old Starship"), "ship", Ship);
        // Create the Ship panel
        this.panel = $('<div>').attr('id', "shipPanel")
            .addClass('location')
            .appendTo('div#locationSlider');
        Engine.updateSlider();
        // Draw the hull label
        var hullRow = $('<div>').attr('id', 'hullRow').appendTo('div#shipPanel');
        $('<div>').addClass('row_key').text(_('hull:')).appendTo(hullRow);
        $('<div>').addClass('row_val').text($SM.get('game.spaceShip.hull')).appendTo(hullRow);
        $('<div>').addClass('clear').appendTo(hullRow);
        // Draw the thrusters label
        var engineRow = $('<div>').attr('id', 'engineRow').appendTo('div#shipPanel');
        $('<div>').addClass('row_key').text(_('engine:')).appendTo(engineRow);
        $('<div>').addClass('row_val').text($SM.get('game.spaceShip.thrusters')).appendTo(engineRow);
        $('<div>').addClass('clear').appendTo(engineRow);
        // Draw the reinforce button
        new Button.Button({
            id: 'reinforceButton',
            text: _('reinforce hull'),
            click: Ship.reinforceHull,
            width: '100px',
            cost: { 'alien alloy': Ship.ALLOY_PER_HULL }
        }).appendTo('div#shipPanel');
        // Draw the engine button
        new Button.Button({
            id: 'engineButton',
            text: _('upgrade engine'),
            click: Ship.upgradeEngine,
            width: '100px',
            cost: { 'alien alloy': Ship.ALLOY_PER_THRUSTER }
        }).appendTo('div#shipPanel');
        // Draw the lift off button
        var b = new Button.Button({
            id: 'liftoffButton',
            text: _('lift off'),
            click: Ship.checkLiftOff,
            width: '100px',
            cooldown: Ship.LIFTOFF_COOLDOWN
        }).appendTo('div#shipPanel');
        if ($SM.get('game.spaceShip.hull') <= 0) {
            Button.setDisabled(b, true);
        }
        // Init Space
        Space.init();
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(Ship.handleStateUpdates);
    },
    options: {}, // Nothing for now
    onArrival: function (transition_diff?) {
        Ship.setTitle();
        if (!$SM.get('game.spaceShip.seenShip')) {
            Notifications.notify(Ship, _('somewhere above the debris cloud, the wanderer fleet hovers. been on this rock too long.'));
            $SM.set('game.spaceShip.seenShip', true);
        }
        AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_SHIP);
        Engine.moveStoresView(null, transition_diff);
    },
    setTitle: function () {
        if (Engine.activeModule == this) {
            document.title = _("An Old Starship");
        }
    },
    reinforceHull: function () {
        if ($SM.get('stores["alien alloy"]', true) < Ship.ALLOY_PER_HULL) {
            Notifications.warn(Ship, _('not enough {0}', _('alien alloy')));
            return false;
        }
        $SM.add('stores["alien alloy"]', -Ship.ALLOY_PER_HULL);
        $SM.add('game.spaceShip.hull', 1);
        if ($SM.get('game.spaceShip.hull') > 0) {
            Button.setDisabled($('#liftoffButton', Ship.panel), false);
        }
        $('#hullRow .row_val', Ship.panel).text($SM.get('game.spaceShip.hull'));
        AudioEngine.playSound(AudioLibrary.REINFORCE_HULL);
    },
    upgradeEngine: function () {
        if ($SM.get('stores["alien alloy"]', true) < Ship.ALLOY_PER_THRUSTER) {
            Notifications.warn(Ship, _('not enough {0}', _('alien alloy')));
            return false;
        }
        $SM.add('stores["alien alloy"]', -Ship.ALLOY_PER_THRUSTER);
        $SM.add('game.spaceShip.thrusters', 1);
        $('#engineRow .row_val', Ship.panel).text($SM.get('game.spaceShip.thrusters'));
        AudioEngine.playSound(AudioLibrary.UPGRADE_ENGINE);
    },
    getMaxHull: function () {
        return $SM.get('game.spaceShip.hull');
    },
    checkLiftOff: function () {
        if (!$SM.get('game.spaceShip.seenWarning')) {
            Events.startEvent({
                title: _('Ready to Leave?'),
                scenes: {
                    'start': {
                        text: [
                            _("time to get out of this place. won't be coming back.")
                        ],
                        buttons: {
                            'fly': {
                                text: _('lift off'),
                                onChoose: function () {
                                    $SM.set('game.spaceShip.seenWarning', true);
                                    Ship.liftOff();
                                },
                                nextScene: 'end'
                            },
                            'wait': {
                                text: _('linger'),
                                onChoose: function () {
                                    Button.clearCooldown($('#liftoffButton'));
                                },
                                nextScene: 'end'
                            }
                        }
                    }
                }
            });
        }
        else {
            Ship.liftOff();
        }
    },
    liftOff: function () {
        $('#outerSlider').animate({ top: '700px' }, 300);
        Space.onArrival();
        Engine.activeModule = Space;
        AudioEngine.playSound(AudioLibrary.LIFT_OFF);
        options.onPlayerAction?.('liftoff');
    },
    handleStateUpdates: function (e?) {
    }
};
// ── Original MPL-2.0 source: script/space.js ──
/**
 * Module that registers spaaaaaaaaace!
 */
var Space = {
    altitude: undefined,
    up: undefined,
    down: undefined,
    left: undefined,
    right: undefined,
    _shipTimer: undefined,
    _volumeTimer: undefined,
    panel: undefined,
    _timer: undefined,
    _panelTimeout: undefined,
    _altitudeTimeout: undefined,
    _asteroidTimeout: undefined,
    ascentEndsAt: undefined,
    nextAltitudeAt: undefined,
    nextAsteroidAt: undefined,
    starsBack: undefined,
    SHIP_SPEED: 3,
    BASE_ASTEROID_DELAY: 500,
    BASE_ASTEROID_SPEED: 1500,
    FTB_SPEED: 60000,
    STAR_WIDTH: 3000,
    STAR_HEIGHT: 3000,
    NUM_STARS: 200,
    STAR_SPEED: 60000,
    FRAME_DELAY: 100,
    stars: null,
    backStars: null,
    ship: null,
    lastMove: null,
    done: false,
    shipX: null,
    shipY: null,
    hull: 0,
    name: "Space",
    init: function (options?) {
        this.options = $.extend(this.options, options);
        // Create the Space panel
        this.panel = $('<div>').attr('id', "spacePanel")
            .addClass('location')
            .appendTo('#outerSlider');
        // Create the ship
        Space.ship = $('<div>').text("@").attr('id', 'ship').appendTo(this.panel);
        // Create the hull display
        var h = $('<div>').attr('id', 'hullRemaining').appendTo(this.panel);
        $('<div>').addClass('row_key').text(_('hull: ')).appendTo(h);
        $('<div>').addClass('row_val').appendTo(h);
        //subscribe to stateUpdates
        $.Dispatch('stateUpdate').subscribe(Space.handleStateUpdates);
    },
    options: {}, // Nothing for now
    onArrival: function () {
        Space.done = false;
        Engine.keyLock = false;
        Space.hull = Ship.getMaxHull();
        Space.altitude = 0;
        Space.setTitle();
        AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_SPACE);
        Space.updateHull();
        Space.up =
            Space.down =
                Space.left =
                    Space.right = false;
        Space.shipX = Space.shipY = 350; Space.lastMove = null;
        Space.ship.css({
            top: '350px',
            left: '350px'
        });
        Space.startAscent();
        Space._shipTimer = setInterval(Space.moveShip, 33);
        Space._volumeTimer = setInterval(Space.lowerVolume, 1000);
        AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_SPACE);
    },
    setTitle: function () {
        if (Engine.activeModule == this) {
            var t;
            if (Space.altitude < 10) {
                t = _("Troposphere");
            }
            else if (Space.altitude < 20) {
                t = _("Stratosphere");
            }
            else if (Space.altitude < 30) {
                t = _("Mesosphere");
            }
            else if (Space.altitude < 45) {
                t = _("Thermosphere");
            }
            else if (Space.altitude < 60) {
                t = _("Exosphere");
            }
            else {
                t = _("Space");
            }
            document.title = t;
        }
    },
    getSpeed: function () {
        return Space.SHIP_SPEED + $SM.get('game.spaceShip.thrusters');
    },
    updateHull: function () {
        $('div#hullRemaining div.row_val', Space.panel).text(Space.hull + '/' + Ship.getMaxHull());
    },
    createAsteroid: function (noNext?) {
        if (Space.done) return;
        var r = Math.random();
        var c;
        if (r < 0.2)
            c = '#';
        else if (r < 0.4)
            c = '$';
        else if (r < 0.6)
            c = '%';
        else if (r < 0.8)
            c = '&';
        else
            c = 'H';
        var x = Math.floor(Math.random() * 700);
        var a = $('<div>').addClass('asteroid').text(c).appendTo('#spacePanel').css('left', x + 'px');
        a.data({
            xMin: x,
            xMax: x + a.width(),
            height: a.height()
        });
        Space.animateAsteroid(a, Space.BASE_ASTEROID_SPEED - Math.floor(Math.random() * (Space.BASE_ASTEROID_SPEED * 0.65)));
        if (!noNext) {
            // Harder
            if (Space.altitude > 10) {
                Space.createAsteroid(true);
            }
            // HARDER
            if (Space.altitude > 20) {
                Space.createAsteroid(true);
                Space.createAsteroid(true);
            }
            // HAAAAAARDERRRRR!!!!1
            if (Space.altitude > 40) {
                Space.createAsteroid(true);
                Space.createAsteroid(true);
            }
            if (!Space.done) {
                Space.scheduleAsteroid(1000 - (Space.altitude * 10));
            }
        }
    },
    scheduleAsteroid: function (delay?) {
        clearTimeout(Space._asteroidTimeout);
        const wait = Math.max(0, delay ?? 0);
        Space.nextAsteroidAt = Date.now() + wait;
        Space._asteroidTimeout = Engine.setTimeout(function () {
            Space._asteroidTimeout = undefined; Space.nextAsteroidAt = undefined;
            if (!Space.done) Space.createAsteroid();
        }, wait, true);
    },
    animateAsteroid: function (a: JQuery, duration: number) {
        a.data({ flightEndsAt: Date.now() + duration, flightDuration: duration });
        a.animate({
            top: '740px'
        }, {
            duration,
            easing: 'linear',
            progress: function () {
                if (Space.done || !this.isConnected) return;
                // Collision detection
                var t = $(this);
                if (t.data('xMin') <= Space.shipX && t.data('xMax') >= Space.shipX) {
                    var aY: string | number = t.css('top');
                    aY = parseFloat(aY.substring(0, aY.length - 2));
                    if (aY <= Space.shipY && aY + t.data('height') >= Space.shipY) {
                        // Collision
                        Engine.log('collision');
                        t.stop(true, false).remove();
                        Space.hull--;
                        Space.updateHull();
                        // play audio on asteroid hit
                        // higher altitudes play higher frequency hits
                        var r = Math.floor(Math.random() * 2);
                        if (Space.altitude > 40) {
                            r += 6;
                            AudioEngine.playSound(AudioLibrary['ASTEROID_HIT_' + r]);
                        }
                        else if (Space.altitude > 20) {
                            r += 4;
                            AudioEngine.playSound(AudioLibrary['ASTEROID_HIT_' + r]);
                        }
                        else {
                            r += 1;
                            AudioEngine.playSound(AudioLibrary['ASTEROID_HIT_' + r]);
                        }
                        if (Space.hull === 0) {
                            Space.crash();
                        }
                    }
                }
            },
            complete: function () {
                $(this).remove();
            }
        });
    },
    moveShip: function () {
        var x = Space.ship.css('left');
        x = parseFloat(x.substring(0, x.length - 2));
        var y = Space.ship.css('top');
        y = parseFloat(y.substring(0, y.length - 2));
        var dx = 0, dy = 0;
        if (Space.up) {
            dy -= Space.getSpeed();
        }
        else if (Space.down) {
            dy += Space.getSpeed();
        }
        if (Space.left) {
            dx -= Space.getSpeed();
        }
        else if (Space.right) {
            dx += Space.getSpeed();
        }
        if (dx !== 0 && dy !== 0) {
            dx = dx / Math.sqrt(2);
            dy = dy / Math.sqrt(2);
        }
        if (Space.lastMove != null) {
            var dt = Date.now() - Space.lastMove;
            dx *= dt / 33;
            dy *= dt / 33;
        }
        x = x + dx;
        y = y + dy;
        if (x < 10) {
            x = 10;
        }
        else if (x > 690) {
            x = 690;
        }
        if (y < 10) {
            y = 10;
        }
        else if (y > 690) {
            y = 690;
        }
        Space.shipX = x;
        Space.shipY = y;
        Space.ship.css({
            left: x + 'px',
            top: y + 'px'
        });
        Space.lastMove = Date.now();
    },
    startAscent: function (remaining?: number, skipInitialAsteroid = false, altitudeDelay = 1000) {
        const duration = remaining ?? Space.FTB_SPEED;
        Space.ascentEndsAt = Date.now() + duration;
        var body_color;
        var to_color;
        if (Engine.isLightsOff()) {
            body_color = '#272823';
            to_color = '#EEEEEE';
        }
        else {
            body_color = '#FFFFFF';
            to_color = '#000000';
        }
        if (remaining !== undefined) body_color = $('body').css('background-color') || body_color;
        $('body').addClass('noMask').css({ backgroundColor: body_color }).animate({
            backgroundColor: to_color
        }, {
            duration,
            easing: 'linear',
            progress: function () {
                var cur = $('body').css('background-color');
                var s = 'linear-gradient(rgba' + cur.substring(3, cur.length - 1) + ', 0) 0%, rgba' +
                    cur.substring(3, cur.length - 1) + ', 1) 100%)';
                $('#notifyGradient').attr('style', 'background-color:' + cur + ';background:-webkit-' + s + ';background:' + s);
            },
            complete: Space.endGame
        });
        Space.drawStars();
        clearInterval(Space._timer); clearTimeout(Space._altitudeTimeout);
        const ascend = function () {
            if (Space.done) return;
            Space.altitude += 1;
            Space.nextAltitudeAt = Date.now() + 1000;
            if (Space.altitude % 10 === 0) Space.setTitle();
            if (Space.altitude > 60) clearInterval(Space._timer);
        };
        Space.nextAltitudeAt = Date.now() + altitudeDelay;
        Space._altitudeTimeout = setTimeout(function () {
            ascend();
            if (!Space.done && Space.altitude <= 60) Space._timer = setInterval(ascend, 1000);
        }, altitudeDelay);
        Space._panelTimeout = Engine.setTimeout(function () {
            if (Engine.isLightsOff())
                $('#spacePanel, .menu, select.menuBtn').animate({ color: '#272823' }, 500, 'linear');
            else
                $('#spacePanel, .menu, select.menuBtn').animate({ color: 'white' }, 500, 'linear');
        }, Math.max(0, duration - Space.FTB_SPEED / 2), true);
        if (!skipInitialAsteroid) Space.createAsteroid();
    },
    drawStars: function (duration?) {
        var starsContainer = $('<div>').attr('id', 'starsContainer').appendTo('body');
        Space.stars = $('<div>').css('bottom', '0px').attr('id', 'stars').appendTo(starsContainer);
        var s1 = $('<div>').css({
            width: Space.STAR_WIDTH + 'px',
            height: Space.STAR_HEIGHT + 'px'
        });
        var s2 = s1.clone();
        Space.stars.append(s1).append(s2);
        Space.drawStarAsync(s1, s2, 0);
        Space.stars.data('speed', Space.STAR_SPEED);
        Space.startAnimation(Space.stars);
        Space.starsBack = $('<div>').css('bottom', '0px').attr('id', 'starsBack').appendTo(starsContainer);
        s1 = $('<div>').css({
            width: Space.STAR_WIDTH + 'px',
            height: Space.STAR_HEIGHT + 'px'
        });
        s2 = s1.clone();
        Space.starsBack.append(s1).append(s2);
        Space.drawStarAsync(s1, s2, 0);
        Space.starsBack.data('speed', Space.STAR_SPEED * 2);
        Space.startAnimation(Space.starsBack);
    },
    startAnimation: function (el?) {
        el.animate({ bottom: '-3000px' }, el.data('speed'), 'linear', function () {
            $(this).css('bottom', '0px');
            Space.startAnimation($(this));
        });
    },
    drawStarAsync: function (el?, el2?, num?) {
        var top = Math.floor(Math.random() * Space.STAR_HEIGHT) + 'px';
        var left = Math.floor(Math.random() * Space.STAR_WIDTH) + 'px';
        $('<div>').text('.').addClass('star').css({
            top: top,
            left: left
        }).appendTo(el);
        $('<div>').text('.').addClass('star').css({
            top: top,
            left: left
        }).appendTo(el2);
        if (num < Space.NUM_STARS) {
            Engine.setTimeout(function () { Space.drawStarAsync(el, el2, num + 1); }, 100);
        }
    },
    crash: function () {
        if (Space.done)
            return;
        Engine.keyLock = true;
        Space.done = true;
        delete State.district17Flight;
        clearTimeout(Space._asteroidTimeout); clearTimeout(Space._altitudeTimeout);
        Space.nextAsteroidAt = Space.nextAltitudeAt = Space.ascentEndsAt = undefined;
        $('#spacePanel .asteroid').stop(true, false).remove();
        clearInterval(Space._timer);
        clearInterval(Space._shipTimer);
        clearInterval(Space._volumeTimer);
        clearTimeout(Space._panelTimeout);
        var body_color;
        if (Engine.isLightsOff())
            body_color = '#272823';
        else
            body_color = '#FFFFFF';
        // Craaaaash!
        $('body').removeClass('noMask').stop().animate({
            backgroundColor: body_color
        }, {
            duration: 300,
            progress: function () {
                var cur = $('body').css('background-color');
                var s = 'linear-gradient(rgba' + cur.substring(3, cur.length - 1) + ', 0) 0%, rgba' +
                    cur.substring(3, cur.length - 1) + ', 1) 100%)';
                $('#notifyGradient').attr('style', 'background-color:' + cur + ';background:-webkit-' + s + ';background:' + s);
            },
            complete: function () {
                Space.stars.remove();
                Space.starsBack.remove();
                Space.stars = Space.starsBack = null;
                $('#starsContainer').remove();
                $('body').attr('style', '');
                $('#notifyGradient').attr('style', '');
                $('#spacePanel').attr('style', '');
            }
        });
        $('.menu, select.menuBtn').animate({ color: '#666' }, 300, 'linear');
        $('#outerSlider').animate({ top: '0px' }, 300, 'linear');
        Engine.activeModule = Ship;
        Ship.onArrival();
        Button.cooldown($('#liftoffButton'));
        Engine.event('progress', 'crash');
        AudioEngine.playSound(AudioLibrary.CRASH);
        Engine.saveGame();
    },
    endGame: function () {
        if (Space.done)
            return;
        Engine.event('progress', 'win');
        Space.done = true;
        options.onPlayerAction?.('flight-win');
        delete State.district17Flight;
        clearTimeout(Space._asteroidTimeout); clearTimeout(Space._altitudeTimeout);
        Space.nextAsteroidAt = Space.nextAltitudeAt = Space.ascentEndsAt = undefined;
        $('#spacePanel .asteroid').stop(true, false).remove();
        clearInterval(Space._timer);
        clearInterval(Space._shipTimer);
        clearInterval(Space._volumeTimer);
        clearTimeout(Engine._saveTimer);
        clearTimeout(Outside._popTimeout);
        clearTimeout(Engine._incomeTimeout);
        clearTimeout(Events._eventTimeout);
        clearTimeout(Room._fireTimer);
        clearTimeout(Room._tempTimer);
        for (var j in Room.Craftables) {
            Room.Craftables[j].button = null;
        }
        for (var k in Room.TradeGoods) {
            Room.TradeGoods[k].button = null;
        }
        delete Outside._popTimeout;
        Engine.saveGame();
        AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_ENDING);
        $('#hullRemaining', Space.panel).animate({ opacity: 0 }, 500, 'linear');
        Space.ship.animate({
            top: '350px',
            left: '240px'
        }, 3000, 'linear', function () {
            Engine.setTimeout(function () {
                Space.ship.animate({
                    top: '-100px'
                }, 200, 'linear', function () {
                    // Restart everything! Play FOREVER!
                    $('#outerSlider').css({ 'left': '0px', 'top': '0px' });
                    $('#locationSlider, #worldPanel, #spacePanel, #notifications').remove();
                    $('#header').empty();
                    Engine.setTimeout(function () {
                        $('body').stop();
                        var container_color;
                        if (Engine.isLightsOff())
                            container_color = '#EEE';
                        else
                            container_color = '#000';
                        $('#starsContainer').animate({
                            opacity: 0,
                            'background-color': container_color
                        }, {
                            duration: 2000,
                            progress: function () {
                                var cur = $('body').css('background-color');
                                var s = 'linear-gradient(rgba' + cur.substring(3, cur.length - 1) + ', 0) 0%, rgba' +
                                    cur.substring(3, cur.length - 1) + ', 1) 100%)';
                                $('#notifyGradient').attr('style', 'background-color:' + cur + ';background:-webkit-' + s + ';background:' + s);
                            },
                            complete: function () {
                                Engine.GAME_OVER = true;
                                Score.save();
                                Prestige.save();
                                $('#starsContainer').remove();
                                $('#content, #notifications').remove();
                                Space.showExpansionEnding().then(() => {
                                    Space.showEndingOptions();
                                    Engine.options = {};
                                    Engine.deleteSave(true);
                                });
                            }
                        });
                    }, 2000);
                });
            }, 2000);
        });
    },
    showExpansionEnding: () => {
        return new Promise<void>((resolve?) => {
            if (!$SM.get('stores["fleet beacon"]')) {
                resolve();
                return;
            }
            const c = $('<div>')
                .addClass('outroContainer')
                .appendTo('body');
            setTimeout(() => {
                $('<div>')
                    .addClass('outro')
                    .html('the beacon pulses gently as the ship glides through space.<br>coordinates are locked. nothing to do but wait.')
                    .appendTo(c)
                    .animate({ opacity: 1 }, 500);
            }, 2000);
            setTimeout(() => {
                $('<div>')
                    .addClass('outro')
                    .html('the beacon glows a solid blue, and then goes dim. the ship slows.<br>gradually, the vast wanderer homefleet comes into view.<br>massive worldships drift unnaturally through clouds of debris, scarred and dead.')
                    .appendTo(c)
                    .animate({ opacity: 1 }, 500);
            }, 7000);
            setTimeout(() => {
                $('<div>')
                    .addClass('outro')
                    .text('the air is running out.')
                    .appendTo(c)
                    .animate({ opacity: 1 }, 500);
            }, 14000);
            setTimeout(() => {
                $('<div>')
                    .addClass('outro')
                    .text('the capsule is cold.')
                    .appendTo(c)
                    .animate({ opacity: 1 }, 500);
            }, 17000);
            setTimeout(() => {
                Button.Button({
                    id: 'wait-btn',
                    text: _('wait'),
                    click: (btn?) => {
                        btn.addClass('disabled');
                        c.animate({ opacity: 0 }, 5000, 'linear', () => {
                            c.remove();
                            setTimeout(resolve, 3000);
                        });
                    }
                }).animate({ opacity: 1 }, 500).appendTo(c);
            }, 19500);
        });
    },
    showEndingOptions: () => {
        $('<center>')
            .addClass('centerCont')
            .appendTo('body');
        $('<span>')
            .addClass('endGame')
            .text(_('score for this game: {0}', Score.calculateScore()))
            .appendTo('.centerCont')
            .animate({ opacity: 1 }, 1500);
        $('<br />')
            .appendTo('.centerCont');
        $('<span>')
            .addClass('endGame')
            .text(_('total score: {0}', Prestige.get().score))
            .appendTo('.centerCont')
            .animate({ opacity: 1 }, 1500);
        $('<br />')
            .appendTo('.centerCont');
        $('<br />')
            .appendTo('.centerCont');
        $('<span>')
            .addClass('endGame endGameOption')
            .attr('data-ending-action', 'restart')
            .text(_("ui.native.menu.restart"))
            .click(Engine.confirmDelete)
            .appendTo('.centerCont')
            .animate({ opacity: 1 }, 1500);
    },
    keyDown: function (event?) {
        switch (event.which) {
            case 38: // Up
            case 87:
                Space.up = true;
                Engine.log('up on');
                break;
            case 40: // Down
            case 83:
                Space.down = true;
                Engine.log('down on');
                break;
            case 37: // Left
            case 65:
                Space.left = true;
                Engine.log('left on');
                break;
            case 39: // Right
            case 68:
                Space.right = true;
                Engine.log('right on');
                break;
        }
    },
    keyUp: function (event?) {
        switch (event.which) {
            case 38: // Up
            case 87:
                Space.up = false;
                Engine.log('up off');
                break;
            case 40: // Down
            case 83:
                Space.down = false;
                Engine.log('down off');
                break;
            case 37: // Left
            case 65:
                Space.left = false;
                Engine.log('left off');
                break;
            case 39: // Right
            case 68:
                Space.right = false;
                Engine.log('right off');
                break;
        }
    },
    handleStateUpdates: function (e?) {
    },
    lowerVolume: function () {
        if (Space.done)
            return;
        // lower audio as ship gets further into space
        var progress = Space.altitude / 60;
        var newVolume = 1.0 - progress;
        AudioEngine.setBackgroundMusicVolume(newVolume, 0.3);
    }
};
// ── Original MPL-2.0 source: script/fabricator.js ──
/**
 * Module that registers the fabricator functionality
 */
const Fabricator = {
    tab: undefined,
    panel: undefined,
    _STORES_OFFSET: 0,
    name: _('Fabricator'),
    Craftables: {
        'energy blade': {
            name: _('energy blade'),
            type: 'weapon',
            buildMsg: _("log.native.fabricate.energyBlade"),
            cost: () => ({
                'alien alloy': 1
            })
        },
        'fluid recycler': {
            name: _('fluid recycler'),
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.fabricate.waterRecycler"),
            cost: () => ({
                'alien alloy': 2
            })
        },
        'cargo drone': {
            name: _('cargo drone'),
            type: 'upgrade',
            maximum: 1,
            buildMsg: _("log.native.fabricate.cargoDrone"),
            cost: () => ({
                'alien alloy': 2
            })
        },
        'kinetic armour': {
            name: _('kinetic armour'),
            type: 'upgrade',
            maximum: 1,
            blueprintRequired: true,
            buildMsg: _("log.native.fabricate.kineticArmor"),
            cost: () => ({
                'alien alloy': 2
            })
        },
        'disruptor': {
            name: _('disruptor'),
            type: 'weapon',
            blueprintRequired: true,
            buildMsg: _("log.native.fabricate.disruptor"),
            cost: () => ({
                'alien alloy': 1
            })
        },
        'hypo': {
            name: _('hypo'),
            type: 'tool',
            blueprintRequired: true,
            buildMsg: _("log.native.fabricate.emergencyInjector"),
            cost: () => ({
                'alien alloy': 1
            }),
            quantity: 5
        },
        'stim': {
            name: _('stim'),
            type: 'tool',
            blueprintRequired: true,
            buildMsg: _("log.native.fabricate.stimulant"),
            cost: () => ({
                'alien alloy': 1
            })
        },
        'plasma rifle': {
            name: _('plasma rifle'),
            type: 'weapon',
            blueprintRequired: true,
            buildMsg: _("log.native.fabricate.plasmaRifle"),
            cost: () => ({
                'alien alloy': 1
            })
        },
        'glowstone': {
            name: _('glow stone'),
            type: 'tool',
            blueprintRequired: true,
            buildMsg: _("log.native.fabricate.lightCore"),
            cost: () => ({
                'alien alloy': 1
            })
        }
    } as Record<string, FabricationRecipe>,
    init: () => {
        if (!$SM.get('features.location.fabricator')) {
            $SM.set('features.location.fabricator', true);
        }
        // Create the Fabricator tab
        Fabricator.tab = Header.addLocation(_("A Whirring Fabricator"), "fabricator", Fabricator, 'ship');
        // Create the Fabricator panel
        Fabricator.panel = $('<div>').attr('id', "fabricatorPanel")
            .addClass('location');
        if (Ship.panel) {
            Fabricator.panel.insertBefore(Ship.panel);
        }
        else {
            Fabricator.panel.appendTo('div#locationSlider');
        }
        $.Dispatch('stateUpdate').subscribe(() => {
            Fabricator.updateBuildButtons();
            Fabricator.updateBlueprints();
        });
        Engine.updateSlider();
        Fabricator.updateBuildButtons();
    },
    onArrival: (transition_diff?) => {
        Fabricator.setTitle();
        Fabricator.updateBlueprints(true);
        if (!$SM.get('game.fabricator.seen')) {
            Notifications.notify(Fabricator, _('the familiar hum of wanderer machinery coming to life. finally, real tools.'));
            $SM.set('game.fabricator.seen', true);
        }
        AudioEngine.playBackgroundMusic(AudioLibrary.MUSIC_SHIP);
        Engine.moveStoresView(null, transition_diff);
    },
    setTitle: () => {
        if (Engine.activeModule == Fabricator) {
            document.title = _("A Whirring Fabricator");
        }
    },
    updateBuildButtons: () => {
        let section = $('#fabricateButtons');
        let needsAppend = false;
        if (section.length === 0) {
            section = $('<div>').attr({ 'id': 'fabricateButtons', 'data-legend': _("ui.native.fabrication.craft") }).css('opacity', 0);
            needsAppend = true;
        }
        for (const [key, value] of Object.entries(Fabricator.Craftables)) {
            const max = $SM.num(key, value) + 1 > value.maximum;
            if (!value.button) {
                if (Fabricator.canFabricate(key)) {
                    const name = _(value.name) + ((value.quantity ?? 1) > 1 ? ` (x${value.quantity})` : '');
                    value.button = new Button.Button({
                        id: 'fabricate_' + key,
                        cost: value.cost(),
                        text: name,
                        click: Fabricator.fabricate,
                        width: '150px',
                        ttPos: section.children().length > 10 ? 'top right' : 'bottom right'
                    }).css('opacity', 0).attr('fabricateThing', key).appendTo(section).animate({ opacity: 1 }, 300, 'linear');
                }
            }
            else {
                // refresh the tooltip
                const costTooltip = $('.tooltip', value.button);
                costTooltip.empty();
                const cost = value.cost();
                for (const [resource, num] of Object.entries(cost)) {
                    $("<div>").addClass('row_key').attr('data-resource-key', resource).text(_(resource)).appendTo(costTooltip);
                    $("<div>").addClass('row_val').text(num).appendTo(costTooltip);
                }
                if (max && value.maxMsg && !value.button.hasClass('disabled')) {
                    Notifications.notify(Fabricator, value.maxMsg);
                }
            }
            if (max) {
                Button.setDisabled(value.button, true);
            }
            else {
                Button.setDisabled(value.button, false);
            }
        }
        if (needsAppend && section.children().length > 0) {
            section.appendTo(Fabricator.panel).animate({ opacity: 1 }, 300, 'linear');
        }
    },
    updateBlueprints: (ignoreStores?) => {
        if (!$SM.get('character.blueprints')) {
            return;
        }
        let blueprints = $('#blueprints');
        let needsAppend = false;
        if (blueprints.length === 0) {
            needsAppend = true;
            blueprints = $('<div>').attr({ 'id': 'blueprints', 'data-legend': _("ui.native.fabrication.blueprints") });
        }
        for (const k in $SM.get('character.blueprints')) {
            const id = 'blueprint_' + k.replace(/ /g, '-');
            let r = $('#' + id);
            if ($SM.get(`character.blueprints["${k}"]`) && r.length === 0) {
                r = $('<div>').attr('id', id).addClass('blueprintRow').appendTo(blueprints);
                $('<div>').addClass('row_key').text(_(k)).appendTo(r);
            }
        }
        if (needsAppend && blueprints.children().length > 0) {
            blueprints.prependTo(Fabricator.panel);
        }
    },
    canFabricate: (itemKey?) => !Fabricator.Craftables[itemKey].blueprintRequired ||
        $SM.get(`character.blueprints['${itemKey}']`),
    fabricate: (button?) => {
        const thing = $(button).attr('fabricateThing');
        const craftable = Fabricator.Craftables[thing];
        const numThings = Math.min(0, $SM.get(`stores['${thing}']`, true));
        if (craftable.maximum <= numThings) {
            return false;
        }
        const storeMod = {};
        const cost = craftable.cost();
        for (const [key, value] of Object.entries(cost)) {
            const have = $SM.get(`stores['${key}']`, true);
            if (have < value) {
                Notifications.warn(Fabricator, _('not enough {0}', _(key)));
                return false;
            }
            else {
                storeMod[key] = have - value;
            }
        }
        $SM.setM('stores', storeMod);
        addStoreWithLog(Fabricator, craftable.buildMsg, thing, craftable.quantity ?? 1);
        AudioEngine.playSound(AudioLibrary.CRAFT);
    }
};
// ── Original MPL-2.0 source: script/prestige.js ──
var Prestige = {
    name: 'Prestige',
    options: {},
    init: function (options?) {
        this.options = $.extend(this.options, options);
    },
    storesMap: [
        { store: 'wood', type: 'g' },
        { store: 'fur', type: 'g' },
        { store: 'meat', type: 'g' },
        { store: 'iron', type: 'g' },
        { store: 'coal', type: 'g' },
        { store: 'sulphur', type: 'g' },
        { store: 'steel', type: 'g' },
        { store: 'cured meat', type: 'g' },
        { store: 'scales', type: 'g' },
        { store: 'teeth', type: 'g' },
        { store: 'leather', type: 'g' },
        { store: 'bait', type: 'g' },
        { store: 'torch', type: 'g' },
        { store: 'cloth', type: 'g' },
        { store: 'bone spear', type: 'w' },
        { store: 'iron sword', type: 'w' },
        { store: 'steel sword', type: 'w' },
        { store: 'bayonet', type: 'w' },
        { store: 'rifle', type: 'w' },
        { store: 'laser rifle', type: 'w' },
        { store: 'bullets', type: 'a' },
        { store: 'energy cell', type: 'a' },
        { store: 'grenade', type: 'a' },
        { store: 'bolas', type: 'a' }
    ],
    getStores: function (reduce?) {
        var stores = [];
        for (var i in this.storesMap) {
            var s = this.storesMap[i];
            stores.push(Math.floor($SM.get('stores["' + s.store + '"]', true) /
                (reduce ? this.randGen(s.type) : 1)));
        }
        return stores;
    },
    get: function () {
        return {
            stores: $SM.get('previous.stores'),
            score: $SM.get('previous.score')
        };
    },
    set: function (prestige?) {
        $SM.set('previous.stores', prestige.stores);
        $SM.set('previous.score', prestige.score);
    },
    save: function () {
        $SM.set('previous.stores', this.getStores(true));
        $SM.set('previous.score', Score.totalScore());
    },
    collectStores: function () {
        var prevStores = $SM.get('previous.stores');
        if (prevStores != null) {
            var toAdd = { insertBefore: undefined, appendTo: undefined };
            for (var i in this.storesMap) {
                var s = this.storesMap[i];
                toAdd[s.store] = prevStores[i];
            }
            $SM.addM('stores', toAdd);
            // Loading the stores clears em from the save
            prevStores.length = 0;
        }
    },
    randGen: function (storeType?) {
        var amount;
        switch (storeType) {
            case 'g':
                amount = Math.floor(Math.random() * 10);
                break;
            case 'w':
                amount = Math.floor(Math.floor(Math.random() * 10) / 2);
                break;
            case 'a':
                amount = Math.ceil(Math.random() * 10 * Math.ceil(Math.random() * 10));
                break;
            default:
                return 1;
        }
        if (amount !== 0) {
            return amount;
        }
        return 1;
    }
};
// ── Original MPL-2.0 source: script/scoring.js ──
var Score = {
    name: 'Score',
    options: {},
    init: function (options?) {
        this.options = $.extend(this.options, options);
    },
    calculateScore: function () {
        var scoreUnadded = Prestige.getStores(false);
        var fullScore = 0;
        var factor = [1, 1.5, 1, 2, 2, 3, 3, 2, 2, 2, 2, 1.5, 1,
            1, 10, 30, 50, 100, 150, 150, 3, 3, 5, 4];
        for (var i = 0; i < factor.length; i++) {
            fullScore += scoreUnadded[i] * factor[i];
        }
        fullScore = fullScore + $SM.get('stores["alien alloy"]', true) * 10;
        fullScore = fullScore + $SM.get('stores["fleet beacon"]', true) * 500;
        fullScore = fullScore + Ship.getMaxHull() * 50;
        return Math.floor(fullScore);
    },
    save: function () {
        $SM.set('playStats.score', Score.calculateScore());
    },
    totalScore: function () {
        return $SM.get('previous.score', true) + Score.calculateScore();
    }
};
// ── Original MPL-2.0 source: script/events/global.js ──
/**
 * Events that can occur when any module is active (Except World. It's special.)
 **/
Events.Global = [
    {
        title: _("event.campExtra.thief.title"),
        isAvailable: function () {
            return (Engine.activeModule == Room || Engine.activeModule == Outside) && $SM.get('game.thieves') == 1;
        },
        scenes: {
            'start': {
                text: [
                    _("event.campExtra.thief.caught"),
                    _("event.campExtra.thief.accomplices"),
                    _("event.campExtra.thief.warning")
                ],
                notification: _("log.native.event.thiefCaught"),
                blink: true,
                buttons: {
                    'kill': {
                        text: _("event.campExtra.thief.hang"),
                        nextScene: { 1: 'hang' }
                    },
                    'spare': {
                        text: _("event.campExtra.thief.spare"),
                        nextScene: { 1: 'spare' }
                    }
                }
            },
            'hang': {
                text: [
                    _("event.campExtra.thief.hanged"),
                    _("event.campExtra.thief.suppliesReturned")
                ],
                onLoad: function () {
                    $SM.set('game.thieves', 2);
                    $SM.remove('income.thieves');
                    $SM.addM('stores', $SM.get('game.stolen'));
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'spare': {
                text: [
                    _("event.campExtra.thief.thanks"),
                    _("event.campExtra.thief.stealth")
                ],
                onLoad: function () {
                    $SM.set('game.thieves', 2);
                    $SM.remove('income.thieves');
                    $SM.addPerk('stealthy');
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_THIEF
    }
];
// ── Original MPL-2.0 source: script/events/room.js ──
/**
 * Events that can occur when the Room module is active
 **/
Events.Room = [
    {
        title: _('The Nomad'),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('stores.fur', true) > 0;
        },
        scenes: {
            'start': {
                text: [
                    _('a nomad shuffles into view, laden with makeshift bags bound with rough twine.'),
                    _("won't say from where he came, but it's clear that he's not staying.")
                ],
                notification: _('a nomad arrives, looking to trade'),
                blink: true,
                buttons: {
                    'buyScales': {
                        text: _('buy scales'),
                        cost: { 'fur': 100 },
                        reward: { 'scales': 1 }
                    },
                    'buyTeeth': {
                        text: _('buy teeth'),
                        cost: { 'fur': 200 },
                        reward: { 'teeth': 1 }
                    },
                    'buyBait': {
                        text: _('buy bait'),
                        cost: { 'fur': 5 },
                        reward: { 'bait': 1 },
                        notification: _('traps are more effective with bait.')
                    },
                    'buyCompass': {
                        available: function () {
                            return $SM.get('stores.compass', true) < 1;
                        },
                        text: _('buy compass'),
                        cost: { fur: 300, scales: 15, teeth: 5 },
                        reward: { 'compass': 1 },
                        notification: _('the old compass is dented and dusty, but it looks to work.')
                    },
                    'goodbye': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_NOMAD
    },
    {
        title: _('event.camp.noises.title'),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('stores.wood');
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.noises.outside.scraping'),
                    _('event.camp.noises.outside.uncertain')
                ],
                notification: _('event.camp.noises.outside.notice'),
                blink: true,
                buttons: {
                    'investigate': {
                        text: _('event.action.investigate'),
                        nextScene: { 0.3: 'stuff', 1: 'nothing' }
                    },
                    'ignore': {
                        text: _('event.action.ignore'),
                        nextScene: 'end'
                    }
                }
            },
            'nothing': {
                text: [
                    _('event.camp.noises.outside.shapes'),
                    _('event.camp.noises.outside.quiet')
                ],
                buttons: {
                    'backinside': {
                        text: _('event.action.returnIndoors'),
                        nextScene: 'end'
                    }
                }
            },
            'stuff': {
                reward: { wood: 100, fur: 10 },
                text: [
                    _('event.camp.noises.outside.bundle'),
                    _('event.camp.noises.outside.silent')
                ],
                buttons: {
                    'backinside': {
                        text: _('event.action.returnIndoors'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_NOISES_OUTSIDE
    },
    {
        title: _('event.camp.noises.title'),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('stores.wood');
        },
        scenes: {
            start: {
                text: [
                    _('event.camp.noises.stores.scratching'),
                    _('event.camp.noises.stores.unknown')
                ],
                notification: _('event.camp.noises.stores.notice'),
                blink: true,
                buttons: {
                    'investigate': {
                        text: _('event.action.investigate'),
                        nextScene: { 0.5: 'scales', 0.8: 'teeth', 1: 'cloth' }
                    },
                    'ignore': {
                        text: _('event.action.ignore'),
                        nextScene: 'end'
                    }
                }
            },
            scales: {
                text: [
                    _('event.camp.noises.stores.wood'),
                    _('event.camp.noises.stores.sheets')
                ],
                onLoad: function () {
                    var numWood = $SM.get('stores.wood', true);
                    numWood = Math.floor(numWood * 0.1);
                    if (numWood === 0)
                        numWood = 1;
                    var numScales = Math.floor(numWood / 5);
                    if (numScales === 0)
                        numScales = 1;
                    $SM.addM('stores', { 'wood': -numWood, 'scales': numScales });
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            teeth: {
                text: [
                    _('event.camp.noises.stores.wood'),
                    _('event.camp.noises.stores.parts')
                ],
                onLoad: function () {
                    var numWood = $SM.get('stores.wood', true);
                    numWood = Math.floor(numWood * 0.1);
                    if (numWood === 0)
                        numWood = 1;
                    var numTeeth = Math.floor(numWood / 5);
                    if (numTeeth === 0)
                        numTeeth = 1;
                    $SM.addM('stores', { 'wood': -numWood, 'teeth': numTeeth });
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            cloth: {
                text: [
                    _('event.camp.noises.stores.wood'),
                    _('event.camp.noises.stores.cloth')
                ],
                onLoad: function () {
                    var numWood = $SM.get('stores.wood', true);
                    numWood = Math.floor(numWood * 0.1);
                    if (numWood === 0)
                        numWood = 1;
                    var numCloth = Math.floor(numWood / 5);
                    if (numCloth === 0)
                        numCloth = 1;
                    $SM.addM('stores', { 'wood': -numWood, 'cloth': numCloth });
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_NOISES_INSIDE
    },
    {
        title: _("event.campExtra.beggar.title"),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('stores.fur');
        },
        scenes: {
            start: {
                text: [
                    _("event.campExtra.beggar.atDoor"),
                    _("event.campExtra.beggar.request")
                ],
                notification: _("log.native.event.beggarArrives"),
                blink: true,
                buttons: {
                    '50furs': {
                        text: _("event.campExtra.action.give50"),
                        cost: { fur: 50 },
                        nextScene: { 0.5: 'scales', 0.8: 'teeth', 1: 'cloth' }
                    },
                    '100furs': {
                        text: _("event.campExtra.action.give100"),
                        cost: { fur: 100 },
                        nextScene: { 0.5: 'teeth', 0.8: 'scales', 1: 'cloth' }
                    },
                    'deny': {
                        text: _('turn him away'),
                        nextScene: 'end'
                    }
                }
            },
            scales: {
                reward: { scales: 20 },
                text: [
                    _("event.campExtra.beggar.thanks"),
                    _("event.campExtra.beggar.sheets")
                ],
                buttons: {
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            teeth: {
                reward: { teeth: 20 },
                text: [
                    _("event.campExtra.beggar.thanks"),
                    _("event.campExtra.beggar.parts")
                ],
                buttons: {
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            cloth: {
                reward: { cloth: 20 },
                text: [
                    _("event.campExtra.beggar.thanks"),
                    _("event.campExtra.beggar.cloth")
                ],
                buttons: {
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_BEGGAR
    },
    {
        title: _("event.campExtra.shadyRepairer.title"),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('game.buildings["hut"]', true) >= 5 && $SM.get('game.buildings["hut"]', true) < 20;
        },
        scenes: {
            'start': {
                text: [
                    _("log.native.event.shadyRepairerArrives"),
                    _("event.campExtra.shadyRepairer.offer")
                ],
                notification: _("log.native.event.shadyRepairerArrives"),
                buttons: {
                    'build': {
                        text: _("event.campExtra.shadyRepairer.cost"),
                        cost: { 'wood': 300 },
                        nextScene: { 0.6: 'steal', 1: 'build' }
                    },
                    'deny': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            'steal': {
                text: [
                    _("log.native.event.shadyRepairerTheft")
                ],
                notification: _("log.native.event.shadyRepairerTheft"),
                buttons: {
                    'end': {
                        text: _('go home'),
                        nextScene: 'end'
                    }
                }
            },
            'build': {
                text: [
                    _("log.native.event.shadyRepairerBuilds")
                ],
                notification: _("log.native.event.shadyRepairerBuilds"),
                onLoad: function () {
                    var n = $SM.get('game.buildings["hut"]', true);
                    if (n < 20) {
                        $SM.set('game.buildings["hut"]', n + 1);
                    }
                },
                buttons: {
                    'end': {
                        text: _('go home'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_SHADY_BUILDER
    },
    {
        title: _("event.campExtra.wanderer.title"),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('stores.wood');
        },
        scenes: {
            start: {
                text: [
                    _("event.campExtra.wanderer.woodOffer"),
                    _("builder's not sure he's to be trusted.")
                ],
                notification: _("log.native.event.wandererArrives"),
                blink: true,
                buttons: {
                    'wood100': {
                        text: _("event.campExtra.action.give100"),
                        cost: { wood: 100 },
                        nextScene: { 1: 'wood100' }
                    },
                    'wood500': {
                        text: _("event.campExtra.action.give500"),
                        cost: { wood: 500 },
                        nextScene: { 1: 'wood500' }
                    },
                    'deny': {
                        text: _('turn him away'),
                        nextScene: 'end'
                    }
                }
            },
            'wood100': {
                text: [
                    _("event.campExtra.wanderer.woodDeparture")
                ],
                action: function (inputDelay?) {
                    var delay = inputDelay || false;
                    Events.saveDelay(function () {
                        addStoreWithLog(Room, _("log.native.camp.wandererWood"), 'wood', 300);
                    }, 'Room[4].scenes.wood100.action', delay);
                },
                onLoad: function () {
                    if (Math.random() < 0.5) {
                        this.action(60);
                    }
                },
                buttons: {
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            'wood500': {
                text: [
                    _("event.campExtra.wanderer.woodDeparture")
                ],
                action: function (inputDelay?) {
                    var delay = inputDelay || false;
                    Events.saveDelay(function () {
                        addStoreWithLog(Room, _("log.native.camp.wandererWood"), 'wood', 1500);
                    }, 'Room[4].scenes.wood500.action', delay);
                },
                onLoad: function () {
                    if (Math.random() < 0.3) {
                        this.action(60);
                    }
                },
                buttons: {
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_MYSTERIOUS_WANDERER
    },
    {
        title: _("event.campExtra.wanderer.title"),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('stores.fur');
        },
        scenes: {
            start: {
                text: [
                    _("event.campExtra.wanderer.fiberOffer"),
                    _("builder's not sure she's to be trusted.")
                ],
                notification: _("log.native.event.wandererArrives"),
                blink: true,
                buttons: {
                    'fur100': {
                        text: _("event.campExtra.action.give100"),
                        cost: { fur: 100 },
                        nextScene: { 1: 'fur100' }
                    },
                    'fur500': {
                        text: _("event.campExtra.action.give500"),
                        cost: { fur: 500 },
                        nextScene: { 1: 'fur500' }
                    },
                    'deny': {
                        text: _("event.campExtra.wanderer.dismiss"),
                        nextScene: 'end'
                    }
                }
            },
            'fur100': {
                text: [
                    _("event.campExtra.wanderer.fiberDeparture")
                ],
                action: function (inputDelay?) {
                    var delay = inputDelay || false;
                    Events.saveDelay(function () {
                        addStoreWithLog(Room, _("log.native.camp.wandererFiber"), 'fur', 300);
                    }, 'Room[5].scenes.fur100.action', delay);
                },
                onLoad: function () {
                    if (Math.random() < 0.5) {
                        this.action(60);
                    }
                },
                buttons: {
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            'fur500': {
                text: [
                    _("event.campExtra.wanderer.fiberDeparture")
                ],
                action: function (inputDelay?) {
                    var delay = inputDelay || false;
                    Events.saveDelay(function () {
                        addStoreWithLog(Room, _("log.native.camp.wandererFiber"), 'fur', 1500);
                    }, 'Room[5].scenes.fur500.action', delay);
                },
                onLoad: function () {
                    if (Math.random() < 0.3) {
                        this.action(60);
                    }
                },
                buttons: {
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_MYSTERIOUS_WANDERER
    },
    {
        title: _('event.camp.scout.title'),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('features.location.world');
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.scout.routes'),
                    _('event.camp.scout.price')
                ],
                notification: _('event.camp.scout.notice'),
                blink: true,
                buttons: {
                    'buyMap': {
                        text: _('event.camp.scout.buyMap'),
                        cost: { 'fur': 200, 'scales': 10 },
                        available: function () {
                            return !World.seenAll;
                        },
                        notification: _('event.camp.scout.mapRevealed'),
                        onChoose: World.applyMap
                    },
                    'learn': {
                        text: _('event.camp.scout.learn'),
                        cost: { 'fur': 1000, 'scales': 50, 'teeth': 20 },
                        available: function () {
                            return !$SM.hasPerk('scout');
                        },
                        onChoose: function () {
                            $SM.addPerk('scout');
                        }
                    },
                    'leave': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_SCOUT
    },
    {
        title: _('event.camp.master.title'),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('features.location.world');
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.master.visitor'),
                    _('event.camp.master.lodging')
                ],
                notification: _('event.camp.master.notice'),
                blink: true,
                buttons: {
                    'agree': {
                        text: _('event.camp.master.accept'),
                        cost: {
                            'cured meat': 100,
                            'fur': 100,
                            'torch': 1
                        },
                        nextScene: { 1: 'agree' }
                    },
                    'deny': {
                        text: _('event.camp.master.decline'),
                        nextScene: 'end'
                    }
                }
            },
            'agree': {
                text: [
                    _('event.camp.master.offerLesson')
                ],
                buttons: {
                    'evasion': {
                        text: _('event.camp.master.evasion'),
                        available: function () {
                            return !$SM.hasPerk('evasive');
                        },
                        onChoose: function () {
                            $SM.addPerk('evasive');
                        },
                        nextScene: 'end'
                    },
                    'precision': {
                        text: _('event.camp.master.precision'),
                        available: function () {
                            return !$SM.hasPerk('precise');
                        },
                        onChoose: function () {
                            $SM.addPerk('precise');
                        },
                        nextScene: 'end'
                    },
                    'force': {
                        text: _('event.camp.master.force'),
                        available: function () {
                            return !$SM.hasPerk('barbarian');
                        },
                        onChoose: function () {
                            $SM.addPerk('barbarian');
                        },
                        nextScene: 'end'
                    },
                    'nothing': {
                        text: _('event.camp.master.skipLesson'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_WANDERING_MASTER
    },
    {
        title: _('event.camp.sickMan.title'),
        isAvailable: function () {
            return Engine.activeModule == Room && $SM.get('stores.medicine', true) > 0;
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.sickMan.approach'),
                    _('event.camp.sickMan.request')
                ],
                notification: _('event.camp.sickMan.notice'),
                blink: true,
                buttons: {
                    'help': {
                        text: _('event.camp.sickMan.giveMedicine'),
                        cost: { 'medicine': 1 },
                        notification: _('event.camp.sickMan.takesMedicine'),
                        nextScene: { 0.1: 'alloy', 0.3: 'cells', 0.5: 'scales', 1.0: 'nothing' }
                    },
                    'ignore': {
                        text: _('event.camp.sickMan.decline'),
                        nextScene: 'end'
                    }
                }
            },
            'alloy': {
                text: [
                    _('event.camp.sickMan.thanks'),
                    _('event.camp.sickMan.reward'),
                    _('event.camp.sickMan.alloy')
                ],
                onLoad: function () {
                    $SM.add('stores["alien alloy"]', 1);
                },
                buttons: {
                    'bye': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            'cells': {
                text: [
                    _('event.camp.sickMan.thanks'),
                    _('event.camp.sickMan.reward'),
                    _('event.camp.sickMan.cells')
                ],
                onLoad: function () {
                    $SM.add('stores["energy cell"]', 3);
                },
                buttons: {
                    'bye': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            'scales': {
                text: [
                    _('event.camp.sickMan.thanks'),
                    _('event.camp.sickMan.reward'),
                    _('event.camp.sickMan.sheets')
                ],
                onLoad: function () {
                    $SM.add('stores.scales', 5);
                },
                buttons: {
                    'bye': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            },
            'nothing': {
                text: [
                    _('event.camp.sickMan.noReward')
                ],
                buttons: {
                    'bye': {
                        text: _('say goodbye'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_SICK_MAN
    }
];
// ── Original MPL-2.0 source: script/events/outside.js ──
/**
 * Events that can occur when the Outside module is active
 **/
Events.Outside = [
    {
        title: _('event.camp.trapWreck.title'),
        isAvailable: function () {
            return Engine.activeModule == Outside && $SM.get('game.buildings["trap"]', true) > 0;
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.trapWreck.damage'),
                    _('event.camp.trapWreck.tracks')
                ],
                onLoad: function () {
                    var numWrecked = Math.floor(Math.random() * $SM.get('game.buildings["trap"]', true)) + 1;
                    $SM.add('game.buildings["trap"]', -numWrecked);
                    Outside.updateVillage();
                    Outside.updateTrapButton();
                },
                notification: _('event.camp.trapWreck.notice'),
                blink: true,
                buttons: {
                    'track': {
                        text: _('event.camp.trapWreck.track'),
                        nextScene: { 0.5: 'nothing', 1: 'catch' }
                    },
                    'ignore': {
                        text: _('event.action.ignore'),
                        nextScene: 'end'
                    }
                }
            },
            'nothing': {
                text: [
                    _('event.camp.trapWreck.trailLost'),
                    _('event.camp.trapWreck.quiet')
                ],
                notification: _('event.action.nothingFound'),
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        nextScene: 'end'
                    }
                }
            },
            'catch': {
                text: [
                    _('event.camp.trapWreck.wreck'),
                    _('event.camp.trapWreck.salvage')
                ],
                notification: _('event.camp.trapWreck.wreckNotice'),
                reward: {
                    fur: 100,
                    meat: 100,
                    teeth: 10
                },
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_RUINED_TRAP
    },
    {
        title: _('event.camp.fire.title'),
        isAvailable: function () {
            return Engine.activeModule == Outside && $SM.get('game.buildings["hut"]', true) > 0 && $SM.get('game.population', true) > 50;
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.fire.destroyed'),
                    _('event.camp.fire.casualties')
                ],
                notification: _('event.camp.fire.notice'),
                blink: true,
                onLoad: function () {
                    Outside.destroyHuts(1);
                },
                buttons: {
                    'mourn': {
                        text: _('event.action.mourn'),
                        notification: _('event.camp.fire.deaths'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_HUT_FIRE
    },
    {
        title: _('event.camp.sickness.title'),
        isAvailable: function () {
            return Engine.activeModule == Outside && $SM.get('game.population', true) > 10 && $SM.get('game.population', true) < 50 && $SM.get('stores.medicine', true) > 0;
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.sickness.spreading'),
                    _('event.camp.illness.urgent')
                ],
                notification: _('event.camp.sickness.notice'),
                blink: true,
                buttons: {
                    'heal': {
                        text: _('event.camp.sickness.oneMedicine'),
                        cost: { 'medicine': 1 },
                        nextScene: { 1: 'healed' }
                    },
                    'ignore': {
                        text: _('event.action.ignoreIt'),
                        nextScene: { 1: 'death' }
                    }
                }
            },
            'healed': {
                text: [
                    _('event.camp.sickness.contained')
                ],
                notification: _('event.camp.sickness.recovered'),
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        nextScene: 'end'
                    }
                }
            },
            'death': {
                text: [
                    _('event.camp.sickness.outbreak'),
                    _('event.camp.sickness.burials'),
                    _('event.camp.illness.nights')
                ],
                notification: _('event.camp.sickness.untreated'),
                onLoad: function () {
                    var numKilled = Math.floor(Math.random() * Math.floor($SM.get('game.population', true) / 2)) + 1;
                    Outside.killVillagers(numKilled);
                },
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_SICKNESS
    },
    {
        title: _('event.camp.plague.title'),
        isAvailable: function () {
            return Engine.activeModule == Outside && $SM.get('game.population', true) > 50 && $SM.get('stores.medicine', true) > 0;
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.plague.spreading'),
                    _('event.camp.illness.urgent')
                ],
                notification: _('event.camp.plague.notice'),
                blink: true,
                buttons: {
                    /* Because there is a serious need for medicine, the price is raised. */
                    'buyMedicine': {
                        text: _('event.camp.plague.buyMedicine'),
                        cost: { 'scales': 70,
                            'teeth': 50 },
                        reward: { 'medicine': 1 }
                    },
                    'heal': {
                        text: _('event.camp.plague.fiveMedicine'),
                        cost: { 'medicine': 5 },
                        nextScene: { 1: 'healed' }
                    },
                    'ignore': {
                        text: _('event.action.doNothing'),
                        nextScene: { 1: 'death' }
                    }
                }
            },
            'healed': {
                text: [
                    _('event.camp.plague.contained'),
                    _('event.camp.plague.losses'),
                    _('event.camp.plague.burial')
                ],
                notification: _('event.camp.plague.recovered'),
                onLoad: function () {
                    var numKilled = Math.floor(Math.random() * 5) + 2;
                    Outside.killVillagers(numKilled);
                },
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        nextScene: 'end'
                    }
                }
            },
            'death': {
                text: [
                    _('event.camp.plague.devastation'),
                    _('event.camp.illness.nights'),
                    _('event.camp.plague.despair')
                ],
                notification: _('event.camp.plague.deaths'),
                onLoad: function () {
                    var numKilled = Math.floor(Math.random() * 80) + 10;
                    Outside.killVillagers(numKilled);
                },
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_PLAGUE
    },
    {
        title: _('event.camp.beastAttack.title'),
        isAvailable: function () {
            return Engine.activeModule == Outside && $SM.get('game.population', true) > 0;
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.beastAttack.arrival'),
                    _('event.camp.beastAttack.repelled'),
                    _('event.camp.beastAttack.retreat')
                ],
                notification: _('event.camp.beastAttack.notice'),
                onLoad: function () {
                    var numKilled = Math.floor(Math.random() * 10) + 1;
                    Outside.killVillagers(numKilled);
                },
                reward: {
                    fur: 100,
                    meat: 100,
                    teeth: 10
                },
                blink: true,
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        notification: _('event.camp.beastAttack.deaths'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_BEAST_ATTACK
    },
    {
        title: _('event.camp.raid.title'),
        isAvailable: function () {
            return Engine.activeModule == Outside && $SM.get('game.population', true) > 0 && $SM.get('game.cityCleared');
        },
        scenes: {
            'start': {
                text: [
                    _('event.camp.raid.gunshot'),
                    _('event.camp.raid.attackers'),
                    _('event.camp.raid.repelled')
                ],
                notification: _('event.camp.raid.notice'),
                onLoad: function () {
                    var numKilled = Math.floor(Math.random() * 40) + 1;
                    Outside.killVillagers(numKilled);
                },
                reward: {
                    bullets: 10,
                    'cured meat': 50
                },
                blink: true,
                buttons: {
                    'end': {
                        text: _('event.action.returnToCamp'),
                        notification: _('event.camp.raid.deaths'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.EVENT_SOLDIER_ATTACK
    }
];
// ── Original MPL-2.0 source: script/events/encounters.js ──
/**
 * Events that can occur when wandering around the world
 **/
Events.Encounters = [
    /* Tier 1 */
    {
        title: _("event.expedition.encounter.snarlingMechBeast.name"),
        isAvailable: function () {
            return World.getDistance() <= 10 && World.getTerrain() == World.TILE.FOREST;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'snarling beast',
                enemyName: _("event.expedition.encounter.snarlingMechBeast.name"),
                deathMessage: _("event.expedition.encounter.snarlingMechBeast.defeated"),
                chara: 'R',
                damage: 1,
                hit: 0.8,
                attackDelay: 1,
                health: 5,
                loot: {
                    'fur': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'meat': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'teeth': {
                        min: 1,
                        max: 3,
                        chance: 0.8
                    }
                },
                notification: _("log.native.encounter.mechBeast")
            }
        }
    },
    {
        title: _("event.expedition.encounter.gauntMan.name"),
        isAvailable: function () {
            return World.getDistance() <= 10 && World.getTerrain() == World.TILE.BARRENS;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'gaunt man',
                enemyName: _("event.expedition.encounter.gauntMan.name"),
                deathMessage: _("event.expedition.encounter.gauntMan.defeated"),
                chara: 'E',
                damage: 2,
                hit: 0.8,
                attackDelay: 2,
                health: 6,
                loot: {
                    'cloth': {
                        min: 1,
                        max: 3,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 1,
                        max: 2,
                        chance: 0.8
                    },
                    'leather': {
                        min: 1,
                        max: 2,
                        chance: 0.5
                    }
                },
                notification: _("log.native.encounter.gauntMan")
            }
        }
    },
    {
        title: _("event.expedition.encounter.strangeBird.name"),
        isAvailable: function () {
            return World.getDistance() <= 10 && World.getTerrain() == World.TILE.FIELD;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'strange bird',
                enemyName: _("event.expedition.encounter.strangeBird.name"),
                deathMessage: _("event.expedition.encounter.strangeBird.defeated"),
                chara: 'R',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 4,
                loot: {
                    'scales': {
                        min: 1,
                        max: 3,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 1,
                        max: 2,
                        chance: 0.5
                    },
                    'meat': {
                        min: 1,
                        max: 3,
                        chance: 0.8
                    }
                },
                notification: _("log.native.encounter.strangeBird")
            }
        }
    },
    {
        title: _("event.expedition.encounter.twoHeadedSpecimen.name"),
        isAvailable: function () {
            return World.getDistance() <= 10 && World.getTerrain() == World.TILE.FIELD;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'two-headed creature',
                enemyName: _("event.expedition.encounter.twoHeadedSpecimen.name"),
                deathMessage: _("event.expedition.encounter.twoHeadedSpecimen.defeated"),
                chara: 'K',
                damage: 2,
                hit: 0.5,
                attackDelay: 3,
                health: 10,
                loot: {
                    'fur': {
                        min: 2,
                        max: 4,
                        chance: 1
                    },
                    'teeth': {
                        min: 2,
                        max: 3,
                        chance: 0.8
                    },
                    'meat': {
                        min: 2,
                        max: 3,
                        chance: 0.8
                    }
                },
                notification: _("log.native.encounter.twoHeadedSpecimen")
            }
        }
    },
    /* Tier 2*/
    {
        title: _("event.expedition.encounter.shiveringMan.name"),
        isAvailable: function () {
            return World.getDistance() > 10 && World.getDistance() <= 20 && World.getTerrain() == World.TILE.BARRENS;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'shivering man',
                enemyName: _("event.expedition.encounter.shiveringMan.name"),
                deathMessage: _("event.expedition.encounter.shiveringMan.defeated"),
                chara: 'E',
                damage: 5,
                hit: 0.5,
                attackDelay: 1,
                health: 20,
                loot: {
                    'cloth': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    },
                    'teeth': {
                        min: 1,
                        max: 2,
                        chance: 0.8
                    },
                    'leather': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    },
                    'medicine': {
                        min: 1,
                        max: 3,
                        chance: 0.7
                    }
                },
                notification: _("log.native.encounter.shiveringMan")
            }
        }
    },
    {
        title: _("event.expedition.encounter.manEater.name"),
        isAvailable: function () {
            return World.getDistance() > 10 && World.getDistance() <= 20 && World.getTerrain() == World.TILE.FOREST;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'man-eater',
                enemyName: _("event.expedition.encounter.manEater.name"),
                deathMessage: _("event.expedition.encounter.manEater.defeated"),
                chara: 'T',
                damage: 3,
                hit: 0.8,
                attackDelay: 1,
                health: 25,
                loot: {
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    }
                },
                notification: _("log.native.encounter.bloodiedCreature")
            }
        }
    },
    {
        title: _("event.expedition.encounter.scavenger.name"),
        isAvailable: function () {
            return World.getDistance() > 10 && World.getDistance() <= 20 && World.getTerrain() == World.TILE.BARRENS;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'scavenger',
                enemyName: _("event.expedition.encounter.scavenger.name"),
                deathMessage: _("event.expedition.encounter.scavenger.defeated"),
                chara: 'E',
                damage: 4,
                hit: 0.8,
                attackDelay: 2,
                health: 30,
                loot: {
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'iron': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.1
                    }
                },
                notification: _("log.native.encounter.scavengerAmbush")
            }
        }
    },
    {
        title: _("event.expedition.encounter.lizard.name"),
        isAvailable: function () {
            return World.getDistance() > 10 && World.getDistance() <= 20 && World.getTerrain() == World.TILE.FIELD;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'lizard',
                enemyName: _("event.expedition.encounter.lizard.name"),
                deathMessage: _("event.expedition.encounter.lizard.defeated"),
                chara: 'T',
                damage: 5,
                hit: 0.8,
                attackDelay: 2,
                health: 20,
                loot: {
                    'scales': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    },
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    }
                },
                notification: _("log.native.encounter.lizard")
            }
        }
    },
    /* Tier 3*/
    {
        title: _("event.expedition.encounter.feralTerror.name"),
        isAvailable: function () {
            return World.getDistance() > 20 && World.getTerrain() == World.TILE.FOREST;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'feral terror',
                enemyName: _("event.expedition.encounter.feralTerror.name"),
                deathMessage: _("event.expedition.encounter.feralTerror.defeated"),
                chara: 'T',
                damage: 6,
                hit: 0.8,
                attackDelay: 1,
                health: 45,
                loot: {
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    }
                },
                notification: _("log.native.encounter.feralTerror")
            }
        }
    },
    {
        title: _("event.expedition.encounter.soldier.name"),
        isAvailable: function () {
            return World.getDistance() > 20 && World.getTerrain() == World.TILE.BARRENS;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'soldier',
                enemyName: _("event.expedition.encounter.soldier.name"),
                deathMessage: _("event.expedition.encounter.soldier.defeated"),
                ranged: true,
                chara: 'D',
                damage: 8,
                hit: 0.8,
                attackDelay: 2,
                health: 50,
                loot: {
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.1
                    }
                },
                notification: _("log.native.encounter.soldier")
            }
        }
    },
    {
        title: _("event.expedition.encounter.sniper.name"),
        isAvailable: function () {
            return World.getDistance() > 20 && World.getTerrain() == World.TILE.FIELD;
        },
        scenes: {
            'start': {
                combat: true,
                enemy: 'sniper',
                enemyName: _("event.expedition.encounter.sniper.name"),
                deathMessage: _("event.expedition.encounter.sniper.defeated"),
                chara: 'D',
                damage: 15,
                hit: 0.8,
                attackDelay: 4,
                health: 30,
                ranged: true,
                loot: {
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.1
                    }
                },
                notification: _("log.native.encounter.sniper")
            }
        }
    }
];
// ── Original MPL-2.0 source: script/events/setpieces.js ──
/**
 * Events that only occur at specific times. Launched manually.
 **/
Events.Setpieces = {
    "outpost": {
        title: _('An Outpost'),
        scenes: {
            'start': {
                text: [
                    _('a safe place in the wilds.')
                ],
                notification: _('a safe place in the wilds.'),
                loot: {
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                onLoad: function () {
                    World.useOutpost();
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_FRIENDLY_OUTPOST
    },
    "swamp": {
        title: _('event.swamp.title'),
        scenes: {
            'start': {
                text: [
                    _('event.swamp.start.reeds'),
                    _('event.swamp.start.frog')
                ],
                notification: _('event.swamp.arrival'),
                buttons: {
                    'enter': {
                        text: _('event.swamp.enter'),
                        nextScene: { 1: 'cabin' }
                    },
                    'leave': {
                        text: _('event.swamp.leave'),
                        nextScene: 'end'
                    }
                }
            },
            'cabin': {
                text: [
                    _('event.swamp.cabin.exterior'),
                    _('event.swamp.cabin.caretaker')
                ],
                buttons: {
                    'talk': {
                        cost: { 'charm': 1 },
                        text: _('event.swamp.talk'),
                        nextScene: { 1: 'talk' }
                    },
                    'leave': {
                        text: _('event.swamp.leave'),
                        nextScene: 'end'
                    }
                }
            },
            'talk': {
                text: [
                    _('event.swamp.talk.acceptChip'),
                    _('event.swamp.talk.transfers'),
                    _('event.swamp.talk.lostContact'),
                    _('event.swamp.talk.warning'),
                    _('event.swamp.talk.rationLesson')
                ],
                onLoad: function () {
                    $SM.addPerk('gastronome');
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                buttons: {
                    'leave': {
                        text: _('event.swamp.leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_SWAMP
    },
    "cave": {
        title: _('A Damp Cave'),
        scenes: {
            'start': {
                text: [
                    _("event.utilityTunnel.entrance.opening"),
                    _("event.utilityTunnel.entrance.visibility")
                ],
                notification: _("log.native.utilityTunnel.entrance"),
                buttons: {
                    'enter': {
                        text: _('go inside'),
                        cost: { torch: 1 },
                        nextScene: { 0.3: 'a1', 0.6: 'a2', 1: 'a3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'a1': {
                combat: true,
                enemy: 'beast',
                enemyPortrait: 'mechanicalBeast',
                enemyName: _('event.expedition.enemy.mechBeast'),
                chara: 'R',
                damage: 1,
                hit: 0.8,
                attackDelay: 1,
                health: 5,
                notification: _("log.native.utilityTunnel.mechBeast"),
                loot: {
                    'fur': {
                        min: 1,
                        max: 10,
                        chance: 1
                    },
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'b1', 1: 'b2' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'a2': {
                text: [
                    _("event.utilityTunnel.passage.narrow"),
                    _("event.utilityTunnel.passage.moss")
                ],
                buttons: {
                    'continue': {
                        text: _("event.utilityTunnel.passage.squeeze"),
                        nextScene: { 0.5: 'b2', 1: 'b3' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'a3': {
                text: [
                    _('the remains of an old camp sits just inside the cave.'),
                    _('bedrolls, torn and blackened, lay beneath a thin layer of dust.')
                ],
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'torch': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'leather': {
                        min: 1,
                        max: 5,
                        chance: 0.3
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'b3', 1: 'b4' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b1': {
                text: [
                    _('the body of a wanderer lies in a small cavern.'),
                    _("rot's been to work on it, and some of the pieces are missing."),
                    /// TRANSLATORS : 'it' is a rotting wanderer's body
                    _("can't tell what left it here.")
                ],
                loot: {
                    'iron sword': {
                        min: 1,
                        max: 1,
                        chance: 1
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'torch': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'c1' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b2': {
                text: [
                    _("event.utilityTunnel.dark.torch"),
                    _("event.utilityTunnel.dark.visibility")
                ],
                notification: _("log.native.utilityTunnel.torchOut"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cost: { 'torch': 1 },
                        nextScene: { 1: 'c1' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'b3': {
                combat: true,
                enemy: 'beast',
                enemyPortrait: 'mechanicalBeast',
                enemyName: _('event.expedition.enemy.mechBeast'),
                chara: 'R',
                damage: 1,
                hit: 0.8,
                attackDelay: 1,
                health: 5,
                notification: _("log.native.utilityTunnel.mechBeast"),
                loot: {
                    'fur': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'teeth': {
                        min: 1,
                        max: 2,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'c2' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b4': {
                combat: true,
                enemy: 'cave lizard',
                chara: 'R',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 6,
                notification: _("log.native.utilityTunnel.crawlerAttack"),
                loot: {
                    'scales': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'teeth': {
                        min: 1,
                        max: 2,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'c2' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c1': {
                combat: true,
                enemy: 'beast',
                chara: 'R',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 10,
                notification: _("log.native.utilityTunnel.beastCharge"),
                loot: {
                    'fur': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'teeth': {
                        min: 1,
                        max: 3,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end1', 1: 'end2' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c2': {
                combat: true,
                enemy: 'lizard',
                enemyPortrait: 'mechanicalBeast',
                enemyName: _('event.expedition.enemy.crawler'),
                chara: 'T',
                damage: 4,
                hit: 0.8,
                attackDelay: 2,
                health: 10,
                notification: _("log.native.utilityTunnel.crawlerApproaches"),
                loot: {
                    'scales': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'teeth': {
                        min: 1,
                        max: 3,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.7: 'end2', 1: 'end3' }
                    },
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end1': {
                text: [
                    _("event.utilityTunnel.nest")
                ],
                onLoad: function () {
                    World.clearDungeon();
                },
                loot: {
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'scales': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end2': {
                text: [
                    _("event.utilityTunnel.supplyCache")
                ],
                loot: {
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'iron': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'steel': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    },
                    'bolas': {
                        min: 1,
                        max: 3,
                        chance: 0.3
                    },
                    'medicine': {
                        min: 1,
                        max: 4,
                        chance: 0.15
                    }
                },
                onLoad: function () {
                    World.clearDungeon();
                },
                buttons: {
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end3': {
                text: [
                    _("event.utilityTunnel.dustyCase")
                ],
                loot: {
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 1
                    },
                    'bolas': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'medicine': {
                        min: 1,
                        max: 3,
                        chance: 0.3
                    }
                },
                onLoad: function () {
                    World.clearDungeon();
                },
                buttons: {
                    'leave': {
                        text: _("event.utilityTunnel.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_CAVE
    },
    "town": {
        title: _('A Deserted Town'),
        scenes: {
            'start': {
                text: [
                    _("event.abandonedDistrict.entrance.houses"),
                    _("event.abandonedDistrict.entrance.streetlights")
                ],
                notification: _("log.native.abandonedDistrict.entrance"),
                buttons: {
                    'enter': {
                        text: _("event.action.explore"),
                        nextScene: { 0.3: 'a1', 0.7: 'a3', 1: 'a2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'a1': {
                text: [
                    _("event.abandonedDistrict.school.soot"),
                    _("event.abandonedDistrict.school.doors")
                ],
                buttons: {
                    'enter': {
                        text: _('enter'),
                        nextScene: { 0.5: 'b1', 1: 'b2' },
                        cost: { torch: 1 }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'a2': {
                combat: true,
                enemy: 'thug',
                chara: 'E',
                damage: 4,
                hit: 0.8,
                attackDelay: 2,
                health: 30,
                loot: {
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                notification: _("log.native.abandonedDistrict.streetAmbush"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'b3', 1: 'b4' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'a3': {
                text: [
                    _("event.abandonedDistrict.clinic.building"),
                    _("event.abandonedDistrict.clinic.cross")
                ],
                buttons: {
                    'enter': {
                        text: _('enter'),
                        nextScene: { 0.5: 'b5', 1: 'end5' },
                        cost: { torch: 1 }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'b1': {
                text: [
                    _("event.abandonedDistrict.locker")
                ],
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'torch': {
                        min: 1,
                        max: 3,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.3
                    },
                    'medicine': {
                        min: 1,
                        max: 3,
                        chance: 0.05
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c1', 1: 'c2' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b2': {
                combat: true,
                enemy: 'scavenger',
                chara: 'E',
                damage: 4,
                hit: 0.8,
                attackDelay: 2,
                health: 30,
                loot: {
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                notification: _("log.native.abandonedDistrict.scavengerDoor"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c2', 1: 'c3' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b3': {
                combat: true,
                enemy: 'beast',
                enemyPortrait: 'mechanicalBeast',
                enemyName: _('event.expedition.enemy.mechBeast'),
                chara: 'R',
                damage: 3,
                hit: 0.8,
                attackDelay: 1,
                health: 25,
                loot: {
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                notification: _("log.native.abandonedDistrict.parkBeast"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c4', 1: 'c5' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b4': {
                text: [
                    _("event.abandonedDistrict.caravan.wagon"),
                    _("event.abandonedDistrict.caravan.salvage")
                ],
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'torch': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.3
                    },
                    'medicine': {
                        min: 1,
                        max: 3,
                        chance: 0.1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c5', 1: 'c6' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b5': {
                combat: true,
                enemy: 'madman',
                chara: 'E',
                damage: 6,
                hit: 0.3,
                attackDelay: 1,
                health: 10,
                loot: {
                    'cloth': {
                        min: 2,
                        max: 4,
                        chance: 0.3
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.9
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.4
                    }
                },
                notification: _("log.native.abandonedDistrict.screamingAttacker"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.3: 'end5', 1: 'end6' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c1': {
                combat: true,
                enemy: 'thug',
                chara: 'E',
                damage: 4,
                hit: 0.8,
                attackDelay: 2,
                health: 30,
                loot: {
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                notification: _("log.native.abandonedDistrict.thug"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'd1' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c2': {
                combat: true,
                enemy: 'beast',
                chara: 'R',
                damage: 3,
                hit: 0.8,
                attackDelay: 1,
                health: 25,
                loot: {
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                notification: _("log.native.abandonedDistrict.classroomBeast"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'd1' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c3': {
                text: [
                    _("event.abandonedDistrict.gym.footsteps"),
                    _("event.abandonedDistrict.gym.torchlight"),
                    _("event.abandonedDistrict.gym.silence")
                ],
                buttons: {
                    'continue': {
                        text: _('enter'),
                        nextScene: { 1: 'd1' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c4': {
                combat: true,
                enemy: 'beast',
                enemyPortrait: 'mechanicalBeast',
                enemyName: _('event.expedition.enemy.mechBeast'),
                chara: 'R',
                damage: 4,
                hit: 0.8,
                attackDelay: 1,
                health: 25,
                loot: {
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                notification: _("log.native.abandonedDistrict.secondBeast"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'd2' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c5': {
                text: [
                    _("event.abandonedDistrict.commotion.ahead"),
                    _("event.abandonedDistrict.commotion.fight")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: 'd2' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c6': {
                text: [
                    _("event.abandonedDistrict.park.basket"),
                    _("event.abandonedDistrict.park.note")
                ],
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'd2' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd1': {
                combat: true,
                enemy: 'scavenger',
                chara: 'E',
                damage: 5,
                hit: 0.8,
                attackDelay: 2,
                health: 30,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    }
                },
                notification: _("log.native.abandonedDistrict.panickedScavenger"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end1', 1: 'end2' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd2': {
                combat: true,
                enemy: 'vigilante',
                chara: 'D',
                damage: 6,
                hit: 0.8,
                attackDelay: 2,
                health: 30,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    }
                },
                notification: _("log.native.abandonedDistrict.wandererCorpse"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end3', 1: 'end4' }
                    },
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end1': {
                text: [
                    _("event.abandonedDistrict.schoolCache.camp"),
                    _("event.abandonedDistrict.schoolCache.scraps")
                ],
                onLoad: function () {
                    World.clearDungeon();
                },
                loot: {
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 1
                    },
                    'steel': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'bolas': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.3
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end2': {
                text: [
                    _("event.abandonedDistrict.scavengerCache.search"),
                    _("event.abandonedDistrict.scavengerCache.use")
                ],
                onLoad: function () {
                    World.clearDungeon();
                },
                loot: {
                    'coal': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'leather': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end3': {
                text: [
                    _("event.abandonedDistrict.glint.hand"),
                    _("event.abandonedDistrict.glint.worth")
                ],
                onLoad: function () {
                    World.clearDungeon();
                },
                loot: {
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 1
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end4': {
                text: [
                    _("event.abandonedDistrict.revenge.reckoning"),
                    _("event.abandonedDistrict.revenge.precedent"),
                    _("event.abandonedDistrict.revenge.bones")
                ],
                onLoad: function () {
                    World.clearDungeon();
                },
                loot: {
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'iron': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'torch': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'bolas': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end5': {
                text: [
                    _("event.abandonedDistrict.clinic.medicine")
                ],
                onLoad: function () {
                    World.clearDungeon();
                },
                loot: {
                    'medicine': {
                        min: 2,
                        max: 5,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end6': {
                text: [
                    _("event.abandonedDistrict.clinic.ransacked"),
                    _("event.abandonedDistrict.clinic.traces")
                ],
                onLoad: function () {
                    World.clearDungeon();
                },
                buttons: {
                    'leave': {
                        text: _("event.abandonedDistrict.leave"),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_TOWN
    },
    "city": {
        title: _('A Ruined City'),
        scenes: {
            'start': {
                text: [
                    _("event.innerCity.entrance.sign"),
                    _("event.innerCity.entrance.towers"),
                    _("event.innerCity.entrance.finds")
                ],
                notification: _("log.native.innerCity.entrance"),
                buttons: {
                    'enter': {
                        text: _("event.action.explore"),
                        nextScene: { 0.2: 'a1', 0.5: 'a2', 0.8: 'a3', 1: 'a4' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'a1': {
                text: [
                    _("event.innerCity.streets.empty"),
                    _("event.innerCity.streets.dust")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: 'b1', 1: 'b2' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'a2': {
                text: [
                    _("event.innerCity.roadblock.barriers"),
                    _("event.innerCity.roadblock.lights")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: 'b3', 1: 'b4' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'a3': {
                text: [
                    _("event.innerCity.settlement.tents"),
                    _("event.innerCity.settlement.faces")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: 'b5', 1: 'b6' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'a4': {
                text: [
                    _("event.innerCity.hospital.entrance")
                ],
                buttons: {
                    'enter': {
                        text: _('enter'),
                        cost: { 'torch': 1 },
                        nextScene: { 0.5: 'b7', 1: 'b8' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'b1': {
                text: [
                    _("event.innerCity.tower.intact"),
                    _("event.innerCity.tower.car"),
                    _("event.innerCity.tower.windows")
                ],
                buttons: {
                    'enter': {
                        text: _('enter'),
                        nextScene: { 0.5: 'c1', 1: 'c2' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'b2': {
                combat: true,
                notification: _("log.native.innerCity.metroLizard"),
                enemy: 'lizard',
                chara: 'R',
                damage: 5,
                hit: 0.8,
                attackDelay: 2,
                health: 20,
                loot: {
                    'scales': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    },
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    }
                },
                buttons: {
                    'descend': {
                        text: _("event.innerCity.metro.descend"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c2', 1: 'c3' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b3': {
                notification: _("log.native.innerCity.streetShot"),
                combat: true,
                enemy: 'sniper',
                chara: 'D',
                damage: 15,
                hit: 0.8,
                attackDelay: 4,
                health: 30,
                ranged: true,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c4', 1: 'c5' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b4': {
                notification: _("log.native.innerCity.soldierEmerges"),
                combat: true,
                enemy: 'soldier',
                ranged: true,
                chara: 'D',
                damage: 8,
                hit: 0.8,
                attackDelay: 2,
                health: 50,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c5', 1: 'c6' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b5': {
                notification: _("log.native.innerCity.manBlocksPath"),
                combat: true,
                enemy: 'frail man',
                chara: 'E',
                damage: 1,
                hit: 0.8,
                attackDelay: 2,
                health: 10,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'leather': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    },
                    'medicine': {
                        min: 1,
                        max: 3,
                        chance: 0.05
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'c7', 1: 'c8' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'b6': {
                text: [
                    _("event.innerCity.settlement.eyes"),
                    _("event.innerCity.settlement.broken")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: 'c8', 1: 'c9' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'b7': {
                text: [
                    _("event.innerCity.hospital.corridors"),
                    _("event.innerCity.hospital.pickedClean")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.3: 'c12', 0.7: 'c10', 1: 'c11' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'b8': {
                notification: _("log.native.innerCity.scalpel"),
                combat: true,
                enemy: 'old man',
                chara: 'E',
                damage: 3,
                hit: 0.5,
                attackDelay: 2,
                health: 10,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'medicine': {
                        min: 1,
                        max: 2,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.3: 'c13', 0.7: 'c11', 1: 'end15' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c1': {
                notification: _("log.native.innerCity.thug"),
                combat: true,
                enemy: 'thug',
                chara: 'E',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 30,
                loot: {
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'cured meat': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'd1', 1: 'd2' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c2': {
                notification: _("log.native.innerCity.carBeast"),
                combat: true,
                enemy: 'beast',
                enemyPortrait: 'mechanicalBeast',
                enemyName: _('event.expedition.enemy.mechBeast'),
                chara: 'R',
                damage: 2,
                hit: 0.8,
                attackDelay: 1,
                health: 30,
                loot: {
                    'meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'fur': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'd2' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c3': {
                text: [
                    _("event.innerCity.platform.street"),
                    _("event.innerCity.platform.light"),
                    _("event.innerCity.platform.sound")
                ],
                buttons: {
                    'enter': {
                        text: _('investigate'),
                        cost: { 'torch': 1 },
                        nextScene: { 0.5: 'd2', 1: 'd3' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c4': {
                text: [
                    _("event.innerCity.courtyard.camp"),
                    /// TRANSLATORS : chainlink is a type of metal fence.
                    _("event.innerCity.courtyard.fence"),
                    _("event.innerCity.courtyard.fires")
                ],
                buttons: {
                    'enter': {
                        text: _('continue'),
                        nextScene: { 0.5: 'd4', 1: 'd5' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c5': {
                text: [
                    _("event.innerCity.voices.ahead"),
                    _("event.innerCity.voices.omen")
                ],
                buttons: {
                    'enter': {
                        text: _('continue'),
                        nextScene: { 1: 'd5' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c6': {
                text: [
                    _("event.innerCity.gunfire.sound"),
                    _("event.innerCity.gunfire.firelight")
                ],
                buttons: {
                    'enter': {
                        text: _('continue'),
                        nextScene: { 0.5: 'd5', 1: 'd6' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c7': {
                text: [
                    /// TRANSLATORS : squatters occupy abandoned dwellings they don't own.
                    _("event.innerCity.crowd.gathers"),
                    _("event.innerCity.crowd.stone")
                ],
                buttons: {
                    'enter': {
                        text: _('continue'),
                        nextScene: { 0.5: 'd7', 1: 'd8' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c8': {
                text: [
                    _("event.innerCity.shop.stall"),
                    _("event.innerCity.shop.owner")
                ],
                loot: {
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 0.8
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'bullets': {
                        min: 1,
                        max: 8,
                        chance: 0.25
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.01
                    },
                    'medicine': {
                        min: 1,
                        max: 4,
                        chance: 0.5
                    }
                },
                buttons: {
                    'enter': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'd8' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c9': {
                text: [
                    _("event.innerCity.dryingMeat.street"),
                    _("event.innerCity.dryingMeat.crowd")
                ],
                loot: {
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'enter': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'd8', 1: 'd9' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c10': {
                text: [
                    _("event.innerCity.operatingRoom.barricade")
                ],
                buttons: {
                    'enter': {
                        text: _('continue'),
                        nextScene: { 0.2: 'end12', 0.6: 'd10', 1: 'd11' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        nextScene: 'end'
                    }
                }
            },
            'c11': {
                notification: _("log.native.innerCity.wardSquatters"),
                combat: true,
                enemy: 'squatters',
                plural: true,
                chara: 'EEE',
                damage: 2,
                hit: 0.7,
                attackDelay: 0.5,
                health: 40,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'cloth': {
                        min: 3,
                        max: 8,
                        chance: 0.8
                    },
                    'medicine': {
                        min: 1,
                        max: 3,
                        chance: 0.3
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'end10' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c12': {
                notification: _("log.native.innerCity.crawlerPack"),
                combat: true,
                enemy: 'lizards',
                plural: true,
                chara: 'RRR',
                damage: 4,
                hit: 0.7,
                attackDelay: 0.7,
                health: 30,
                loot: {
                    'meat': {
                        min: 3,
                        max: 8,
                        chance: 1
                    },
                    'teeth': {
                        min: 2,
                        max: 4,
                        chance: 1
                    },
                    'scales': {
                        min: 3,
                        max: 5,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'end10' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'c13': {
                text: [
                    _("event.innerCity.dryingMeat.ward")
                ],
                loot: {
                    'cured meat': {
                        min: 3,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end10', 1: 'end11' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd1': {
                notification: _("log.native.innerCity.stairwellBird"),
                combat: true,
                enemy: 'bird',
                chara: 'R',
                damage: 5,
                hit: 0.7,
                attackDelay: 1,
                health: 45,
                loot: {
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end1', 1: 'end2' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd2': {
                text: [
                    _("event.innerCity.rubble.debris"),
                    _("event.innerCity.rubble.salvage")
                ],
                loot: {
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'steel': {
                        min: 1,
                        max: 10,
                        chance: 0.8
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.01
                    },
                    'cloth': {
                        min: 1,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'end2' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd3': {
                notification: _("log.native.innerCity.rats"),
                combat: true,
                enemy: 'rats',
                plural: true,
                chara: 'RRR',
                damage: 1,
                hit: 0.8,
                attackDelay: 0.25,
                health: 60,
                loot: {
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end2', 1: 'end3' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd4': {
                notification: _("log.native.innerCity.bayonet"),
                combat: true,
                enemy: 'veteran',
                chara: 'D',
                damage: 6,
                hit: 0.8,
                attackDelay: 2,
                health: 45,
                loot: {
                    'bayonet': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end4', 1: 'end5' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd5': {
                notification: _("log.native.innerCity.secondSoldier"),
                combat: true,
                enemy: 'soldier',
                ranged: true,
                chara: 'D',
                damage: 8,
                hit: 0.8,
                attackDelay: 2,
                health: 50,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'end5' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd6': {
                notification: _("log.native.innerCity.maskedSoldier"),
                combat: true,
                enemy: 'commando',
                chara: 'D',
                ranged: true,
                damage: 3,
                hit: 0.9,
                attackDelay: 2,
                health: 55,
                loot: {
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end5', 1: 'end6' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd7': {
                notification: _("log.native.innerCity.crowd"),
                combat: true,
                enemy: 'squatters',
                plural: true,
                chara: 'EEE',
                damage: 2,
                hit: 0.7,
                attackDelay: 0.5,
                health: 40,
                loot: {
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end7', 1: 'end8' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd8': {
                notification: _("log.native.innerCity.branch"),
                combat: true,
                enemy: 'youth',
                chara: 'E',
                damage: 2,
                hit: 0.7,
                attackDelay: 1,
                health: 45,
                loot: {
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'end8' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd9': {
                notification: _("log.native.innerCity.squatter"),
                combat: true,
                enemy: 'squatter',
                chara: 'E',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 20,
                loot: {
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: 'end8', 1: 'end9' }
                    },
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'd10': {
                notification: _("log.native.innerCity.doorAttack"),
                combat: true,
                enemy: 'deformed',
                chara: 'T',
                damage: 8,
                hit: 0.6,
                attackDelay: 2,
                health: 40,
                loot: {
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'teeth': {
                        min: 2,
                        max: 2,
                        chance: 1
                    },
                    'steel': {
                        min: 1,
                        max: 3,
                        chance: 0.6
                    },
                    'scales': {
                        min: 2,
                        max: 3,
                        chance: 0.1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'end14' }
                    }
                }
            },
            'd11': {
                notification: _("log.native.innerCity.tentacles"),
                combat: true,
                enemy: 'tentacles',
                plural: true,
                chara: 'TTT',
                damage: 2,
                hit: 0.6,
                attackDelay: 0.5,
                health: 60,
                loot: {
                    'meat': {
                        min: 10,
                        max: 20,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'end13' }
                    }
                }
            },
            'end1': {
                text: [
                    _("event.innerCity.birdNest.shine"),
                    _("event.innerCity.birdNest.finds")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    bullets: {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    bolas: {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end2': {
                text: [
                    _("event.innerCity.pickedClean.empty"),
                    _("event.innerCity.pickedClean.scavengers")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    torch: {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end3': {
                text: [
                    /// TRANSLATORS : a platform in the subway
                    _("event.innerCity.secondPlatform.exit"),
                    _("event.innerCity.secondPlatform.scorchMarks"),
                    _("event.innerCity.secondPlatform.casualties")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    rifle: {
                        min: 1,
                        max: 1,
                        chance: 0.8
                    },
                    bullets: {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'laser rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.3
                    },
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.3
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.3
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end4': {
                text: [
                    _("event.innerCity.militaryCache.supplies"),
                    _("event.innerCity.militaryCache.munitions"),
                    _("event.innerCity.militaryCache.lethal")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    rifle: {
                        min: 1,
                        max: 1,
                        chance: 1
                    },
                    bullets: {
                        min: 1,
                        max: 10,
                        chance: 1
                    },
                    grenade: {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end5': {
                text: [
                    _("event.innerCity.patrolAftermath.salvage"),
                    _("event.innerCity.patrolAftermath.reinforcements"),
                    _("event.innerCity.patrolAftermath.departure")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    rifle: {
                        min: 1,
                        max: 1,
                        chance: 1
                    },
                    bullets: {
                        min: 1,
                        max: 10,
                        chance: 1
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'medicine': {
                        min: 1,
                        max: 4,
                        chance: 0.1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end6': {
                text: [
                    _("event.innerCity.burningSettlement.fire"),
                    _("event.innerCity.burningSettlement.casualties"),
                    _("event.innerCity.burningSettlement.salvage")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'laser rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'cured meat': {
                        min: 1,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end7': {
                text: [
                    _("event.innerCity.abandonedBelongings.flight"),
                    _("event.innerCity.abandonedBelongings.salvage")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 0.8
                    },
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'cured meat': {
                        min: 1,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end8': {
                text: [
                    _("event.innerCity.canvasSack.owner"),
                    _("event.innerCity.canvasSack.contents"),
                    _("event.innerCity.canvasSack.empty")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'steel sword': {
                        min: 1,
                        max: 1,
                        chance: 0.8
                    },
                    'bolas': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'cured meat': {
                        min: 1,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end9': {
                text: [
                    _("event.innerCity.hut.child"),
                    _("event.innerCity.hut.belongings"),
                    _("event.innerCity.canvasSack.empty")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'bolas': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end10': {
                text: [
                    _("event.innerCity.operatingRoom.stench"),
                    _("event.innerCity.operatingRoom.items"),
                    _("event.innerCity.operatingRoom.empty")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 1,
                        chance: 0.3
                    },
                    'medicine': {
                        min: 1,
                        max: 5,
                        chance: 0.3
                    },
                    'teeth': {
                        min: 3,
                        max: 8,
                        chance: 1
                    },
                    'scales': {
                        min: 4,
                        max: 7,
                        chance: 0.9
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end11': {
                text: [
                    _("event.innerCity.medicineCabinet.hallway"),
                    _("event.innerCity.medicineCabinet.empty")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    },
                    'medicine': {
                        min: 3,
                        max: 10,
                        chance: 1
                    },
                    'teeth': {
                        min: 1,
                        max: 2,
                        chance: 0.2
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end12': {
                text: [
                    _("event.innerCity.stockpile")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 3,
                        chance: 0.2
                    },
                    'medicine': {
                        min: 3,
                        max: 10,
                        chance: 0.5
                    },
                    'bullets': {
                        min: 2,
                        max: 8,
                        chance: 1
                    },
                    'torch': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'grenade': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'alien alloy': {
                        min: 1,
                        max: 2,
                        chance: 0.8
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end13': {
                text: [
                    _("event.innerCity.tentacles.defeated"),
                    _("event.innerCity.tentacles.victims")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'steel sword': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 2,
                        chance: 0.3
                    },
                    'teeth': {
                        min: 2,
                        max: 8,
                        chance: 1
                    },
                    'cloth': {
                        min: 3,
                        max: 6,
                        chance: 0.5
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.1
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end14': {
                text: [
                    /// TRANSLATORS : warped means extremely disfigured.
                    _("event.innerCity.lab.defeated"),
                    _("event.innerCity.lab.equipment")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'energy cell': {
                        min: 2,
                        max: 5,
                        chance: 0.8
                    },
                    'medicine': {
                        min: 3,
                        max: 12,
                        chance: 1
                    },
                    'cloth': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'steel': {
                        min: 2,
                        max: 3,
                        chance: 0.3
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.3
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'end15': {
                text: [
                    _("event.innerCity.oldManCache")
                ],
                onLoad: function () {
                    World.clearDungeon();
                    $SM.set('game.cityCleared', true);
                },
                loot: {
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.8
                    },
                    'medicine': {
                        min: 1,
                        max: 4,
                        chance: 1
                    },
                    'cured meat': {
                        min: 3,
                        max: 7,
                        chance: 1
                    },
                    'bolas': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'fur': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'leave': {
                        text: _("event.innerCity.leave"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_CITY
    },
    "house": {
        title: _('An Old House'),
        scenes: {
            'start': {
                text: [
                    _("event.expedition.site.apartment.siding"),
                    _("event.expedition.site.apartment.openDoor")
                ],
                notification: _("log.native.apartment.entrance"),
                buttons: {
                    'enter': {
                        text: _('go inside'),
                        nextScene: { 0.25: 'medicine', 0.5: 'supplies', 1: 'occupied' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'supplies': {
                text: [
                    _("event.expedition.site.apartment.untouched"),
                    _("event.expedition.site.apartment.oldWell")
                ],
                onLoad: function () {
                    World.markVisited(World.curPos[0], World.curPos[1]);
                    World.setWater(World.getMaxWater());
                    Notifications.notify(null, _("log.native.expedition.waterRefilled"));
                },
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 10,
                        chance: 0.8
                    },
                    'leather': {
                        min: 1,
                        max: 10,
                        chance: 0.2
                    },
                    'cloth': {
                        min: 1,
                        max: 10,
                        chance: 0.5
                    }
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'medicine': {
                text: [
                    _("event.expedition.site.apartment.ransacked"),
                    _("event.expedition.site.apartment.floorboards")
                ],
                onLoad: function () {
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                loot: {
                    'medicine': {
                        min: 2,
                        max: 5,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'occupied': {
                combat: true,
                enemy: 'squatter',
                chara: 'E',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 10,
                notification: _("log.native.apartment.rustyBlade"),
                onLoad: function () {
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 10,
                        chance: 0.8
                    },
                    'leather': {
                        min: 1,
                        max: 10,
                        chance: 0.2
                    },
                    'cloth': {
                        min: 1,
                        max: 10,
                        chance: 0.5
                    }
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_HOUSE
    },
    "battlefield": {
        title: _('A Forgotten Battlefield'),
        scenes: {
            'start': {
                text: [
                    _('a battle was fought here, long ago.'),
                    _('battered technology from both sides lays dormant on the blasted landscape.')
                ],
                onLoad: function () {
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                loot: {
                    'rifle': {
                        min: 1,
                        max: 3,
                        chance: 0.5
                    },
                    'bullets': {
                        min: 5,
                        max: 20,
                        chance: 0.8
                    },
                    'laser rifle': {
                        min: 1,
                        max: 3,
                        chance: 0.3
                    },
                    'energy cell': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    },
                    'grenade': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.3
                    }
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_BATTLEFIELD
    },
    "borehole": {
        title: _('A Huge Borehole'),
        scenes: {
            'start': {
                text: [
                    _('a huge hole is cut deep into the earth, evidence of the past harvest.'),
                    _('they took what they came for, and left.'),
                    _('castoff from the mammoth drills can still be found by the edges of the precipice.')
                ],
                onLoad: function () {
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                loot: {
                    'alien alloy': {
                        min: 1,
                        max: 3,
                        chance: 1
                    }
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_BOREHOLE
    },
    "ship": {
        title: _('A Crashed Ship'),
        scenes: {
            'start': {
                onLoad: function () {
                    World.markVisited(World.curPos[0], World.curPos[1]);
                    World.drawRoad();
                    World.state.ship = true;
                },
                text: [
                    _('the familiar curves of a wanderer vessel rise up out of the dust and ash. '),
                    _("lucky that the natives can't work the mechanisms."),
                    _('with a little effort, it might fly again.')
                ],
                buttons: {
                    'leavel': {
                        text: _("event.expedition.action.salvage"),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_CRASHED_SHIP
    },
    "sulphurmine": {
        title: _('The Sulphur Mine'),
        scenes: {
            'start': {
                text: [
                    _("event.expedition.site.chemicalDepot.occupation"),
                    _("event.expedition.site.chemicalDepot.patrol")
                ],
                notification: _("log.native.chemicalDepot.perimeter"),
                buttons: {
                    'attack': {
                        text: _('attack'),
                        nextScene: { 1: 'a1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'a1': {
                combat: true,
                enemy: 'soldier',
                ranged: true,
                chara: 'D',
                damage: 8,
                hit: 0.8,
                attackDelay: 2,
                health: 50,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                notification: _("log.native.chemicalDepot.soldier"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'a2' }
                    },
                    'run': {
                        text: _("event.expedition.action.run"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'a2': {
                combat: true,
                enemy: 'soldier',
                ranged: true,
                chara: 'D',
                damage: 8,
                hit: 0.8,
                attackDelay: 2,
                health: 50,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                notification: _("log.native.chemicalDepot.reinforcements"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'a3' }
                    },
                    'run': {
                        text: _("event.expedition.action.run"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'a3': {
                combat: true,
                enemy: 'veteran',
                chara: 'D',
                damage: 10,
                hit: 0.8,
                attackDelay: 2,
                health: 65,
                loot: {
                    'bayonet': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                notification: _("log.native.chemicalDepot.bayonet"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'cleared' }
                    }
                }
            },
            'cleared': {
                text: [
                    _("event.expedition.site.chemicalDepot.cleared"),
                    _("event.expedition.site.chemicalDepot.safe")
                ],
                notification: _("log.native.chemicalDepot.secured"),
                onLoad: function () {
                    World.drawRoad();
                    World.state.sulphurmine = true;
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_SULPHUR_MINE
    },
    "coalmine": {
        title: _('The Coal Mine'),
        scenes: {
            'start': {
                text: [
                    _("event.expedition.site.thermalStation.campfire"),
                    _("event.expedition.site.thermalStation.weaponsReady")
                ],
                notification: _("log.native.thermalStation.occupied"),
                buttons: {
                    'attack': {
                        text: _('attack'),
                        nextScene: { 1: 'a1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'a1': {
                combat: true,
                enemy: 'man',
                chara: 'E',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 10,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                notification: _("log.native.thermalStation.secondFighter"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'a2' }
                    },
                    'run': {
                        text: _("event.expedition.action.run"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'a2': {
                combat: true,
                enemy: 'man',
                chara: 'E',
                damage: 3,
                hit: 0.8,
                attackDelay: 2,
                health: 10,
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                notification: _("log.native.thermalStation.secondFighter"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'a3' }
                    },
                    'run': {
                        text: _("event.expedition.action.run"),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            'a3': {
                combat: true,
                enemy: 'chief',
                chara: 'D',
                damage: 5,
                hit: 0.8,
                attackDelay: 2,
                health: 20,
                loot: {
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'iron': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                notification: _("log.native.thermalStation.chief"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'cleared' }
                    }
                }
            },
            'cleared': {
                text: [
                    _("event.expedition.site.thermalStation.stillness"),
                    _("event.expedition.site.chemicalDepot.safe")
                ],
                notification: _("log.native.thermalStation.secured"),
                onLoad: function () {
                    World.drawRoad();
                    World.state.coalmine = true;
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_COAL_MINE
    },
    "ironmine": {
        title: _('The Iron Mine'),
        scenes: {
            'start': {
                text: [
                    _("event.expedition.site.metalWarehouse.abandonedTools"),
                    _("event.expedition.site.metalWarehouse.bones"),
                    _("event.expedition.site.metalWarehouse.howls")
                ],
                notification: _("log.native.metalWarehouse.entrance"),
                buttons: {
                    'enter': {
                        text: _('go inside'),
                        nextScene: { 1: 'enter' },
                        cost: { 'torch': 1 }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'enter': {
                combat: true,
                enemy: 'beastly matriarch',
                chara: 'T',
                damage: 4,
                hit: 0.8,
                attackDelay: 2,
                health: 10,
                loot: {
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'scales': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'cloth': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    }
                },
                notification: _("log.native.metalWarehouse.creature"),
                buttons: {
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: 'cleared' }
                    }
                }
            },
            'cleared': {
                text: [
                    _("event.expedition.site.metalWarehouse.beastDown"),
                    _("event.expedition.site.chemicalDepot.safe")
                ],
                notification: _("log.native.metalWarehouse.secured"),
                onLoad: function () {
                    World.drawRoad();
                    World.state.ironmine = true;
                    World.markVisited(World.curPos[0], World.curPos[1]);
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_IRON_MINE
    },
    "cache": {
        title: _('A Destroyed Village'),
        scenes: {
            'start': {
                text: [
                    _('a destroyed village lies in the dust.'),
                    _('charred bodies litter the ground.')
                ],
                /// TRANSLATORS : tang = strong metallic smell, wanderer afterburner = ship's engines
                notification: _('the metallic tang of wanderer afterburner hangs in the air.'),
                buttons: {
                    'enter': {
                        text: _('enter'),
                        nextScene: { 1: 'underground' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            'underground': {
                text: [
                    _('a shack stands at the center of the village.'),
                    _('there are still supplies inside.')
                ],
                buttons: {
                    'take': {
                        text: _('take'),
                        nextScene: { 1: 'exit' }
                    }
                }
            },
            'exit': {
                text: [
                    _('all the work of a previous generation is here.'),
                    _('ripe for the picking.')
                ],
                onLoad: function () {
                    World.markVisited(World.curPos[0], World.curPos[1]);
                    Prestige.collectStores();
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        },
        audio: AudioLibrary.LANDMARK_DESTROYED_VILLAGE
    }
};
// ── Original MPL-2.0 source: script/events/executioner.js ──
const Enemies = { Executioner: {} as Record<string, EventScene> };
Enemies.Executioner = {
    'guard': {
        combat: true,
        notification: _("log.native.destroyedSettlement.motionSensor"),
        enemy: 'mechanical guard',
        enemyName: _("event.expedition.enemy.mechanicalGuard"),
        ranged: true,
        chara: 'G',
        damage: 10,
        hit: 0.8,
        attackDelay: 2,
        health: 60,
        loot: {
            'energy cell': {
                min: 1,
                max: 5,
                chance: 0.8
            },
            'laser rifle': {
                min: 1,
                max: 1,
                chance: 0.8
            },
            'alien alloy': {
                min: 1,
                max: 1,
                chance: 0.2
            }
        },
    },
    'quadruped': {
        combat: true,
        notification: _("log.native.destroyedSettlement.defensePlatform"),
        enemy: 'mechanical quadruped',
        enemyName: _("event.expedition.enemy.quadrupedSentry"),
        ranged: false,
        chara: 'Q',
        damage: 8,
        hit: 0.8,
        attackDelay: 1,
        health: 70,
        loot: {
            'alien alloy': {
                min: 2,
                max: 4,
                chance: 0.2
            }
        }
    },
    'medic': {
        combat: true,
        notification: _("log.native.destroyedSettlement.medicalDrone"),
        enemy: 'broken medic',
        enemyName: _("event.expedition.enemy.damagedMedicalRobot"),
        ranged: false,
        chara: 'M',
        damage: 15,
        hit: 0.8,
        attackDelay: 3,
        health: 80,
        atHealth: {
            40: (fighter?) => {
                Events.setStatus(fighter, 'venomous');
                return 'venomous';
            }
        },
        loot: {
            'alien alloy': {
                min: 1,
                max: 2,
                chance: 1
            },
            'hypo': {
                min: 1,
                max: 4,
                chance: 0.2
            }
        }
    },
    'turret': {
        combat: true,
        notification: _("log.native.destroyedSettlement.turret"),
        enemy: 'defence turret',
        enemyName: _("event.expedition.enemy.defenseTurret"),
        ranged: true,
        chara: 'T',
        damage: 25,
        hit: 0.8,
        attackDelay: 4,
        health: 50,
        loot: {
            'energy cell': {
                min: 1,
                max: 5,
                chance: 0.8
            },
            'alien alloy': {
                min: 1,
                max: 1,
                chance: 0.8
            },
            'laser rifle': {
                min: 1,
                max: 1,
                chance: 0.2
            }
        },
    }
};
Events.Executioner = {
    "executioner-intro": {
        title: _('A Ravaged Battleship'),
        audio: AudioLibrary.LANDMARK_CRASHED_SHIP,
        scenes: {
            'start': {
                notification: _("log.native.mothership.entrance"),
                text: [
                    _('the remains of a massive battleship lie here, like a silent sealed city.'),
                    _("event.expedition.site.mothership.crashTrench"),
                    _("event.expedition.site.mothership.hullBreach")
                ],
                buttons: {
                    'enter': {
                        text: _('enter'),
                        cost: { torch: 1 },
                        nextScene: { 1: '1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '1': {
                text: [
                    _("event.expedition.site.mothership.emergencyLight"),
                    _("event.expedition.site.mothership.liveWiring")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.4: '2-1', 0.8: '2-2', 1: '2-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '2-1': {
                'text': [
                    _("event.expedition.site.mothership.webbedCorridor"),
                    _("event.expedition.site.mothership.writhingDarkness"),
                    _("event.expedition.site.mothership.suspendedPack")
                ],
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '3-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3-1': {
                notification: _("log.native.mothership.arthropod"),
                combat: true,
                enemy: 'chitinous horror',
                chara: 'H',
                damage: 1,
                hit: 0.7,
                attackDelay: 0.25,
                health: 60,
                loot: {
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    },
                    'scales': {
                        min: 5,
                        max: 10,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '4-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '4-1': {
                notification: _("log.native.mothership.insect"),
                combat: true,
                enemy: 'chitinous queen',
                chara: 'Q',
                damage: 1,
                hit: 0.7,
                attackDelay: 0.25,
                health: 70,
                loot: {
                    'meat': {
                        min: 8,
                        max: 12,
                        chance: 0.8
                    },
                    'scales': {
                        min: 8,
                        max: 12,
                        chance: 0.5
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '5' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '2-2': {
                notification: _("log.native.mothership.operative"),
                combat: true,
                enemy: 'operative',
                chara: 'O',
                damage: 8,
                hit: 0.8,
                attackDelay: 2,
                health: 60,
                loot: {
                    'bayonet': {
                        min: 1,
                        max: 1,
                        chance: 0.5
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '3-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '3-2': {
                'text': [
                    _("event.expedition.site.mothership.securityCamp"),
                    _("event.expedition.site.mothership.wallCuts"),
                    _("event.expedition.site.mothership.copperWire"),
                    _("event.expedition.site.mothership.bedrolls")
                ],
                loot: {
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'torch': {
                        min: 1,
                        max: 3,
                        chance: 0.8
                    },
                    'bullets': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'alien alloy': {
                        min: 1,
                        max: 2,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4-2': {
                notification: _("log.native.mothership.researcher"),
                combat: true,
                enemy: 'researcher',
                chara: 'R',
                damage: 1,
                hit: 0.8,
                attackDelay: 2,
                health: 20,
                loot: {
                    'torch': {
                        min: 1,
                        max: 3,
                        chance: 0.8
                    },
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'cured meat': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '5' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '2-3': {
                'text': [
                    _("event.expedition.site.mothership.barricade"),
                    _("event.expedition.site.mothership.meltedWalls"),
                    _("event.expedition.site.mothership.abandonedWeapons")
                ],
                loot: {
                    'laser rifle': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'plasma rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '3-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3-3': {
                'text': [
                    _("event.expedition.site.mothership.remains"),
                    _("event.expedition.site.mothership.shuffling")
                ],
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.5
                    },
                    'cloth': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4-3': {
                combat: true,
                enemy: 'ancient beast',
                enemyName: _("event.expedition.enemy.rogueLabBeast"),
                chara: 'A',
                damage: 6,
                hit: 0.8,
                attackDelay: 1,
                health: 60,
                loot: {
                    'fur': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'teeth': {
                        min: 5,
                        max: 10,
                        chance: 0.8
                    }
                },
                notification: _("log.native.mothership.labBeast"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '5' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '5': {
                'text': [
                    _("event.expedition.site.mothership.maintenancePanel"),
                    _("event.expedition.site.mothership.liveSystems")
                ],
                buttons: {
                    'power': {
                        text: _("event.expedition.action.powerCycle"),
                        nextScene: { 1: '6' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '6': {
                combat: true,
                notification: _("log.native.mothership.defensesOnline"),
                enemy: 'automated turret',
                enemyName: _("event.expedition.enemy.automatedTurret"),
                ranged: true,
                chara: 'T',
                damage: 10,
                hit: 0.8,
                attackDelay: 2.5,
                health: 60,
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'laser rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '7' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '7': {
                'text': [
                    _("event.expedition.site.mothership.antechamber"),
                    _("event.expedition.site.mothership.openHatch"),
                    _("event.expedition.site.mothership.device")
                ],
                onLoad: () => {
                    World.drawRoad();
                    World.state.executioner = true;
                },
                buttons: {
                    'leave': {
                        text: _("event.expedition.action.takeDevice"),
                        nextScene: 'end'
                    }
                }
            }
        }
    },
    "executioner-antechamber": {
        title: _('A Ravaged Battleship'),
        audio: AudioLibrary.LANDMARK_CRASHED_SHIP,
        scenes: {
            'start': {
                'text': [
                    _("event.expedition.site.mothership.wideCorridor"),
                    _("event.expedition.site.mothership.elevatorBank")
                ],
                buttons: {
                    'engineering': {
                        text: _('engineering'),
                        available: function () {
                            return !World.state.engineering;
                        },
                        nextEvent: 'executioner-engineering'
                    },
                    'medical': {
                        text: _('medical'),
                        available: function () {
                            return !World.state.medical;
                        },
                        nextEvent: 'executioner-medical'
                    },
                    'martial': {
                        text: _('martial'),
                        available: function () {
                            return !World.state.martial;
                        },
                        nextEvent: 'executioner-martial'
                    },
                    'command': {
                        text: _('command deck'),
                        available: function () {
                            return World.state.engineering && World.state.medical && World.state.martial;
                        },
                        nextEvent: 'executioner-command'
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        }
    },
    "executioner-engineering": {
        title: _('Engineering Wing'),
        audio: AudioLibrary.LANDMARK_CRASHED_SHIP,
        scenes: {
            'start': {
                'text': [
                    _("event.expedition.site.engineering.damagedCorridor"),
                    _("event.expedition.site.engineering.flicker")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.3: '1-1', 0.7: '1-2', 1: '1-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '1-1': {
                text: [
                    _("event.expedition.site.engineering.assemblyLine"),
                    _("event.expedition.site.engineering.finalProducts")
                ],
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'laser rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '2-1a', 1: '2-1b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '2-1a': {
                combat: true,
                notification: _("log.native.engineeringWing.assemblyArms"),
                enemy: 'unruly welder',
                enemyName: _("event.expedition.enemy.faultyWeldingArm"),
                ranged: false,
                chara: 'W',
                damage: 13,
                hit: 0.8,
                attackDelay: 2,
                health: 50,
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'alien alloy': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '3-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '2-1b': {
                text: [
                    _("event.expedition.site.engineering.sparkingArms"),
                    _("event.expedition.site.engineering.machineNoise")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '3-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3-1': {
                ...Enemies.Executioner.guard,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '1-2': {
                ...Enemies.Executioner.turret,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '2-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '2-2': {
                text: [
                    _("event.expedition.site.engineering.engineRoom"),
                    _("event.expedition.site.engineering.preciseDamage"),
                    _("event.expedition.site.engineering.recoverParts")
                ],
                loot: {
                    'alien alloy': {
                        min: 2,
                        max: 5,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '3-2a', 1: '3-2b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3-2a': {
                ...Enemies.Executioner.guard,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '3-2b': {
                text: [
                    _("event.expedition.site.engineering.enginesDestroyed"),
                    _("event.expedition.site.engineering.grounded")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '1-3': {
                text: [
                    _("event.expedition.site.engineering.junctionFire"),
                    _("event.expedition.site.engineering.corridorFire")
                ],
                buttons: {
                    'water': {
                        text: _("event.expedition.action.extinguish"),
                        cost: { 'water': 5 },
                        nextScene: { 0.5: '2-3a', 1: '2-3b' }
                    },
                    'run': {
                        text: _("event.expedition.action.rushThrough"),
                        cost: { 'hp': 10 },
                        nextScene: { 0.5: '2-3a', 1: '2-3b' }
                    }
                }
            },
            '2-3a': {
                ...Enemies.Executioner.guard,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '3-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '2-3b': {
                text: [
                    _("event.expedition.site.engineering.hangingRobots"),
                    _("event.expedition.site.engineering.corrodedWiring")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '3-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3-3': {
                text: [
                    _("event.expedition.site.engineering.raidedPost"),
                    _("event.expedition.site.engineering.remainingSupplies")
                ],
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'laser rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.7
                    },
                    'grenade': {
                        min: 1,
                        max: 3,
                        chance: 0.6
                    },
                    'plasma rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4': {
                text: [
                    _("event.expedition.site.engineering.researchRoom"),
                    _("event.expedition.site.engineering.poweredMachine")
                ],
                buttons: {
                    'use': {
                        text: _("event.expedition.action.useMachine"),
                        cost: { 'alien alloy': 1 },
                        onChoose: function () {
                            World.setHp(World.getMaxHealth());
                        },
                        nextScene: { 1: '4-heal' }
                    },
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '5-1', 1: '5-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4-heal': {
                text: [
                    _("event.expedition.site.engineering.repairTreatment")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '5-1', 1: '5-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '5-1': {
                ...Enemies.Executioner.turret,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '6' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '5-2': {
                text: [
                    _("event.expedition.site.engineering.unfinishedMachines")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '6' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '6': {
                text: [
                    _("event.expedition.site.engineering.experimentalPlans"),
                    _("event.expedition.site.engineering.usefulPlan")
                ],
                loot: {
                    'hypo blueprint': {
                        min: 1,
                        max: 1,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '7-intro' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '7-intro': {
                text: [
                    _("event.expedition.site.engineering.incomingMachine")
                ],
                buttons: {
                    'fight': {
                        text: _("event.expedition.action.fight"),
                        nextScene: { 1: '7' }
                    }
                }
            },
            '7': {
                combat: true,
                notification: _("log.native.engineeringWing.automaton"),
                enemy: 'unstable prototype',
                enemyName: _("event.expedition.enemy.unstablePrototype"),
                ranged: false,
                chara: 'P',
                damage: 5,
                hit: 0.8,
                attackDelay: 2,
                health: 150,
                specials: [{
                        delay: 5,
                        action: (fighter?) => {
                            Events.setStatus(fighter, 'shield');
                            return 'shield';
                        }
                    }],
                loot: {
                    'alien alloy': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'kinetic armour blueprint': {
                        min: 1,
                        max: 1,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '8' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '8': {
                text: [
                    _("event.expedition.site.engineering.exitElevator"),
                    _("event.expedition.site.engineering.wayOut")
                ],
                onLoad: () => {
                    World.state.engineering = true;
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        }
    },
    "executioner-martial": {
        title: _('Martial Wing'),
        audio: AudioLibrary.LANDMARK_CRASHED_SHIP,
        scenes: {
            'start': {
                text: [
                    _("event.expedition.site.security.elevatorBattlefield"),
                    _("event.expedition.site.security.blockedElevator")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '1': {
                text: [
                    _("event.expedition.site.security.fork"),
                    _("event.expedition.site.security.sealedLeft")
                ],
                buttons: {
                    'explode': {
                        text: _("event.expedition.action.blastDoor"),
                        cost: { grenade: 1 },
                        nextScene: { 1: '2-1' }
                    },
                    'right': {
                        text: _("event.expedition.action.goRight"),
                        nextScene: { 0.5: '2-2', 1: '2-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '2-1': {
                text: [
                    _("event.expedition.site.security.blastedDoor"),
                    _("event.expedition.site.security.weaponHall")
                ],
                loot: {
                    'energy blade': {
                        min: 2,
                        max: 5,
                        chance: 1
                    },
                    'laser rifle': {
                        min: 2,
                        max: 5,
                        chance: 1
                    },
                    'energy cell': {
                        min: 5,
                        max: 20,
                        chance: 1
                    },
                    'grenade': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    },
                    'plasma rifle': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '3-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3-1': {
                ...Enemies.Executioner.turret,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '4-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '4-1': {
                text: [
                    _("event.expedition.site.security.lockedDoor"),
                    _("event.expedition.site.security.openableDoor")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '5' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '2-2': {
                ...Enemies.Executioner.turret,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: '3-2a', 1: '3-2b' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '3-2a': {
                ...Enemies.Executioner.quadruped,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '4-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '3-2b': {
                text: [
                    _("event.expedition.site.security.silence")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4-2': {
                text: [
                    _("event.expedition.site.security.emptyCabins"),
                    _("event.expedition.site.security.foundSupplies")
                ],
                loot: {
                    'energy cell': {
                        min: 1,
                        max: 5,
                        chance: 1
                    },
                    'energy blade': {
                        min: 1,
                        max: 1,
                        chance: 0.2
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '5' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '2-3': {
                text: [
                    _("event.expedition.site.security.ruinedTurrets"),
                    _("event.expedition.site.security.usableScrap")
                ],
                loot: {
                    'alien alloy': {
                        min: 1,
                        max: 3,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '3-3a', 1: '3-3b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3-3a': {
                ...Enemies.Executioner.guard,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '4-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '3-3b': {
                text: [
                    _("event.expedition.site.security.liveSensors"),
                    _("event.expedition.site.security.avoidSensors")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4-3' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4-3': {
                ...Enemies.Executioner.quadruped,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '5' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '5': {
                text: [
                    _("event.expedition.site.security.scorchedBarricade"),
                    _("event.expedition.site.security.barricadeRemains")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '6' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '6': {
                text: [
                    _('documents are scattered down the hall, most charred and curled.'),
                    _('this one looks interesting.')
                ],
                loot: {
                    'plasma rifle blueprint': {
                        min: 1,
                        max: 1,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '7-1', 1: '7-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '7-1': {
                text: [
                    _("event.expedition.site.security.planningRoom"),
                    _("event.expedition.site.security.cityMaps")
                ],
                buttons: {
                    'scavenge': {
                        text: _("event.expedition.action.collectMaps"),
                        onChoose: () => {
                            for (let i = 0; i < 3; i++) {
                                World.applyMap();
                            }
                        },
                        nextScene: { 1: '8-1a' }
                    },
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '8-1b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '8-1a': {
                ...Enemies.Executioner.guard,
                notification: _("log.native.martialWing.noise"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '9-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '8-1b': {
                text: [
                    _("event.expedition.site.security.avoidSentry"),
                    _("event.expedition.site.security.workingSentries")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '9-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '9-1': {
                ...Enemies.Executioner.guard,
                notification: _("log.native.martialWing.secondMachine"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '10' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '7-2': {
                text: [
                    _("event.expedition.site.security.breachedCheckpoint"),
                    _("event.expedition.site.security.containmentRows")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '8-2a', 1: '8-2b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '8-2a': {
                text: [
                    _("event.expedition.site.security.emptyCells"),
                    _("event.expedition.site.security.brokenCables")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '9-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '8-2b': {
                text: [
                    _("event.expedition.site.security.fallenGuards"),
                    _("event.expedition.site.security.guardsWeapons")
                ],
                loot: {
                    'laser rifle': {
                        min: 2,
                        max: 2,
                        chance: 1
                    },
                    'energy cell': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '9-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '9-2': {
                ...Enemies.Executioner.quadruped,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '10' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '10': {
                'text': [
                    _("event.expedition.site.security.trainingGround"),
                    _("event.expedition.site.security.repairChamber")
                ],
                buttons: {
                    'use': {
                        text: _("event.expedition.action.useMachine"),
                        cost: { 'alien alloy': 1 },
                        onChoose: function () {
                            World.setHp(World.getMaxHealth());
                        },
                        nextScene: { 1: '11' }
                    },
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '11' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '11': {
                'text': [
                    _("event.expedition.site.security.yardMovement"),
                    _("event.expedition.site.security.sparringAutomaton")
                ],
                buttons: {
                    'engage': {
                        text: _("event.expedition.action.engage"),
                        nextScene: { 1: '12' }
                    }
                }
            },
            '12': {
                combat: true,
                notification: _("log.native.martialWing.machineAttack"),
                enemy: 'murderous robot',
                enemyName: _("event.expedition.enemy.rogueCombatMachine"),
                ranged: false,
                chara: 'M',
                damage: 10,
                hit: 0.8,
                attackDelay: 3,
                health: 250,
                specials: [{
                        delay: 13,
                        action: (fighter?) => {
                            Events.setStatus(fighter, 'energised');
                            return 'energised';
                        }
                    }],
                loot: {
                    'alien alloy': {
                        min: 1,
                        max: 3,
                        chance: 1
                    },
                    'disruptor blueprint': {
                        min: 1,
                        max: 1,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '13' }
                    }
                }
            },
            '13': {
                'text': [
                    _("event.expedition.site.security.sparringWreck"),
                    _("event.expedition.site.security.searchedDeck")
                ],
                onLoad: () => {
                    World.state.martial = true;
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        }
    },
    "executioner-medical": {
        title: _('Medical Wing'),
        audio: AudioLibrary.LANDMARK_CRASHED_SHIP,
        scenes: {
            'start': {
                'text': [
                    _("event.expedition.site.medical.emptyCorridor"),
                    _("event.expedition.site.medical.sparedDeck")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '1': {
                ...Enemies.Executioner.turret,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '2': {
                'text': [
                    _("event.expedition.site.medical.intactCorridor"),
                    _("event.expedition.site.medical.noCombat")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '3a', 1: '3b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3a': {
                ...Enemies.Executioner.quadruped,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '3b': {
                'text': [
                    _('automated guardians still stalk the halls, unaware that their masters have long gone.'),
                    _("event.expedition.site.medical.slowMachines")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4': {
                'text': [
                    _("event.expedition.site.medical.gurneyTracks"),
                    _("event.expedition.site.medical.patientTransport")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '5-1', 1: '5-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '5-1': {
                ...Enemies.Executioner.medic,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: '6-1a', 1: '6-1b' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '6-1a': {
                ...Enemies.Executioner.medic,
                notification: _("log.native.medicalWing.moreMachines"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '7-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '6-1b': {
                'text': [
                    _("event.expedition.site.medical.motionlessRobots"),
                    _("event.expedition.site.medical.unnoticed")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '7-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '7-1': {
                'text': [
                    _("event.expedition.site.medical.dispatchBay"),
                    _("event.expedition.site.medical.graffiti")
                ],
                loot: {
                    'laser rifle': {
                        min: 1,
                        max: 1,
                        chance: 1
                    },
                    'energy cell': {
                        min: 3,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '8' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '5-2': {
                'text': [
                    _("event.expedition.site.medical.strategyRoom"),
                    _("event.expedition.site.medical.secureLocker")
                ],
                buttons: {
                    'force': {
                        text: _("event.expedition.action.forceLocker"),
                        nextScene: { 1: '6-2a-intro' }
                    },
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '6-2b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '6-2a-intro': {
                'text': [
                    _("event.expedition.site.medical.rustedHinges"),
                ],
                loot: {
                    'energy cell': {
                        min: 5,
                        max: 10,
                        chance: 1
                    },
                    'hypo': {
                        min: 1,
                        max: 3,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '6-2a' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '6-2a': {
                ...Enemies.Executioner.medic,
                notification: _("log.native.medicalWing.noise"),
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '7-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '6-2b': {
                'text': [
                    _("event.expedition.site.medical.stayQuiet"),
                    _("event.expedition.site.medical.corridorNoise")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '7-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '7-2': {
                ...Enemies.Executioner.quadruped,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '8' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '8': {
                combat: true,
                notification: _("log.native.medicalWing.robot"),
                enemy: 'unstable automaton',
                enemyName: _("event.expedition.enemy.faultyAutomaton"),
                ranged: false,
                chara: 'A',
                damage: 10,
                hit: 0.7,
                attackDelay: 2,
                health: 100,
                explosion: 30,
                loot: {
                    'glowstone blueprint': {
                        min: 1,
                        max: 1,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '9' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '9': {
                'text': [
                    _("event.expedition.site.medical.nextCheckpoint"),
                    _("event.expedition.site.medical.tighterSecurity")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '10a', 1: '10b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '10a': {
                ...Enemies.Executioner.guard,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '11' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '10b': {
                'text': [
                    _("event.expedition.site.medical.slipThrough"),
                    _("event.expedition.site.medical.lowPressure")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '11' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '11': {
                ...Enemies.Executioner.medic,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 0.5: '12-1', 1: '12-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '12-1': {
                'text': [
                    _("event.expedition.site.medical.frostedCabinets"),
                    _("event.expedition.site.medical.biologicalSamples")
                ],
                loot: {
                    'cured meat': {
                        min: 5,
                        max: 10,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '13-1a', 1: '13-1b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '13-1a': {
                ...Enemies.Executioner.guard,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '14-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '13-1b': {
                'text': [
                    _("event.expedition.site.medical.dronePatrol"),
                    _("event.expedition.site.medical.fixedRoutes")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '14-1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '14-1': {
                ...Enemies.Executioner.medic,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '15' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '12-2': {
                'text': [
                    _("event.expedition.site.medical.fireRemains"),
                    _("event.expedition.site.medical.strange")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '13-2a', 1: '13-2b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '13-2a': {
                ...Enemies.Executioner.medic,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '14-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '13-2b': {
                'text': [
                    _("event.expedition.site.medical.metallicAir"),
                    _("event.expedition.site.medical.explosives")
                ],
                loot: {
                    'grenade': {
                        min: 3,
                        max: 8,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '14-2' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '14-2': {
                ...Enemies.Executioner.medic,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '15' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '15': {
                'text': [
                    _("event.expedition.site.medical.openCells"),
                    _("event.expedition.site.medical.movement")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '16' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '16': {
                combat: true,
                notification: _("log.native.medicalWing.specimen"),
                enemy: 'malformed experiment',
                enemyName: _("event.expedition.enemy.mutatedSpecimen"),
                ranged: false,
                chara: 'E',
                damage: 5,
                hit: 0.8,
                attackDelay: 2,
                health: 200,
                specials: [{
                        delay: 16,
                        action: (fighter?) => {
                            Events.setStatus(fighter, 'enraged');
                            return 'enraged';
                        }
                    }],
                loot: {
                    'stim blueprint': {
                        min: 1,
                        max: 1,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '17' }
                    }
                }
            },
            '17': {
                'text': [
                    _("event.expedition.site.medical.lastBreath"),
                    _("event.expedition.site.medical.nothingLeft")
                ],
                onLoad: () => {
                    World.state.medical = true;
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        }
    },
    "executioner-command": {
        title: _('Command Deck'),
        audio: AudioLibrary.LANDMARK_CRASHED_SHIP,
        scenes: {
            'start': {
                'text': [
                    _('the path to the command bridge is wide, walls adorned with decorative shields.'),
                    _("event.expedition.site.command.noFighting")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '1' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '1': {
                ...Enemies.Executioner.guard,
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '2' }
                    },
                    'leave': {
                        text: _('leave'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: 'end'
                    }
                }
            },
            '2': {
                'text': [
                    _("event.expedition.site.command.lounge"),
                    _("event.expedition.site.command.possibleSupplies")
                ],
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 0.5: '3a', 1: '3b' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3a': {
                'text': [
                    _("event.expedition.site.command.weaponCache"),
                    _("event.expedition.site.command.goodLuck")
                ],
                loot: {
                    'energy cell': {
                        min: 3,
                        max: 10,
                        chance: 1
                    },
                    'grenade': {
                        min: 1,
                        max: 5,
                        chance: 0.8
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '3b': {
                'text': [
                    _("event.expedition.site.command.medicalSupplies")
                ],
                loot: {
                    'hypo': {
                        min: 1,
                        max: 3,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        nextScene: { 1: '4' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '4': {
                'text': [
                    _('the command deck is empty, save for a squat figure sitting motionless in the centre of the room.'),
                    _("event.expedition.site.command.figureRises")
                ],
                buttons: {
                    'approach': {
                        text: _("event.expedition.action.approach"),
                        nextScene: { 1: '5' }
                    },
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            },
            '5': {
                'text': [
                    _('wanderer form, but not quite flesh. not quite metal either. a crystal set into its chest pulses with light.'),
                    _('it says it saw the rebellion coming. said it made arrangements.'),
                    _('says it can\'t die.')
                ],
                buttons: {
                    'observe': {
                        text: _("event.expedition.action.observe"),
                        nextScene: { 1: '6' }
                    }
                }
            },
            '6': {
                combat: true,
                notification: _("log.native.commandDeck.wanderer"),
                enemy: 'immortal wanderer',
                enemyName: _("event.expedition.enemy.regenerativeSubject"),
                ranged: false,
                chara: '@',
                damage: 12,
                hit: 0.8,
                attackDelay: 2,
                health: 500,
                onLoad: () => {
                    Events._lastSpecial = 'none';
                },
                specials: [{
                        delay: 7,
                        action: (fighter?) => {
                            const last = Events._lastSpecial ?? 'none';
                            const possible = ['shield', 'enraged', 'meditation'].filter((p?) => p !== last);
                            const status = possible[Math.floor(Math.random() * possible.length)];
                            Events.setStatus(fighter, status);
                            Events._lastSpecial = status;
                            return status;
                        }
                    }],
                loot: {
                    'fleet beacon': {
                        min: 1,
                        max: 1,
                        chance: 1
                    }
                },
                buttons: {
                    'continue': {
                        text: _('continue'),
                        cooldown: Events._LEAVE_COOLDOWN,
                        nextScene: { 1: '7' }
                    }
                }
            },
            '7': {
                'text': [
                    _('the crystal pulses brightly, then goes dark. the assailant shimmers as its shape becomes less defined.'),
                    _('then it is gone.'),
                    _('time to get out of here.')
                ],
                onLoad: () => {
                    World.clearDungeon();
                },
                buttons: {
                    'leave': {
                        text: _('leave'),
                        nextScene: 'end'
                    }
                }
            }
        }
    }
};

 Events.Setpieces[SOUTH_RIDGE_SITE] = createSouthRidgeEvent(_, () => World.state,
     Events.Executioner['executioner-command'].scenes['6'], _('leave'));

 const installedDispatch=$.Dispatch;
 return {Engine,Room,Outside,World,Path,Ship,Space,Fabricator,Events,Notifications,Button,$SM,AudioEngine,
 get State(){return State;},
 get productionShortages(){return productionShortages.get(State) ?? noProductionShortages;},
 translate:_,replaceState(next){productionShortages.delete(next);State=next;},
 dispose(){if(disposed)return;disposed=true;for(const id of timeouts)window.clearTimeout(id);for(const id of intervals)window.clearInterval(id);timeouts.clear();intervals.clear(); $('body').off('keydown',Engine.keyDown).off('keyup',Engine.keyUp); $('#outerSlider').off('swipeleft',Engine.swipeLeft).off('swiperight',Engine.swipeRight).off('swipeup',Engine.swipeUp).off('swipedown',Engine.swipeDown);
 for(const node of [...document.body.children]) if(!existingBodyNodes.has(node)&&node.matches('.menu,.eventPanel,.outroContainer,#starsContainer')) $(node).stop(true,true).remove();
 if(eventHost)$(eventHost).children('.eventPanel').stop(true,false).remove();
 if(document.onmousedown===eventNullifier||document.onmousedown===eventPassthrough)document.onmousedown=previousMouseDown;
 if(document.onselectstart===eventNullifier||document.onselectstart===eventPassthrough)document.onselectstart=previousSelectStart;
 if($.Dispatch===installedDispatch){if(previousDispatch)$.Dispatch=previousDispatch;else Reflect.deleteProperty($,'Dispatch');}Engine.topics={};
 }
 };
}
