import type { MessageId } from './i18n/messages.js';
import type { EventScene } from './types.js';

// The wanderer is seen from behind. Enemies turn toward the near left corner.
export const combatPortraits = {
  wanderer: String.raw`
               .-''''-.
             .'/////::;\
             |/////::/_;>
              '\:::;.'/
                |::|_/
            _..-'--''--.._
          .'  /.:   .-''\ '.
         / .-'|::::/::::_|  \_
        / /   |:::/::::/ |   '\
        \ \   |_/:///// / '--._\
         \_\   \:://:::/       '
          ''    '---=-'\
               / .-.    '.
              / /   \     \
             /_/     '._   \
             | /        \   |
            _/ /         \  \
           /__ /          \_ '--._
           '---'            '----'
`,
  scavenger: String.raw`
                  _..-._
                .'//:::/\
               /_:::/// /
              <.:|::/_.'
               \_/|:|
            .---\_/_'---._
         .-'  _/  \::_   /\
        / .--/ .:::\  \_/ .|
    .--'_/  /:://:::\_/  //
   (____/   |:://::::/ .-'
             \_:_:::/ /
            .'    '--'\
           / /'---.\  |
          /_/       \ |
         / /         \ \
       _/_/           \_\
`,
  soldier: String.raw`
                  .-=====--.
                 /==+==+==#=\
                <_________:_/>
                 <.:|#:// /
                  \_:-'|_/
             _..--'===='--._
           .';;;.  |#| .;;;.'.
  <============[::]:=:[::]---\
   '----'--'----\__/:::\__/\  \
                |#|#:#|#|  \_/
                |#|#:#|#|
                '---==--'
                / /   \ \
               /_/     \_\
              /_/       \_\
            _/__/       \___\
`,
  beast: String.raw`
             /\  /\
            /::\/::\ _..------.._
           / .::/--'':/:/;;/:::::'--._
          /o_;:/    /::::::;;/:::::   '\_
      .--<__  /   .'/:://::::::;;/    .-. \
     (._ .:/ /'--'  |:::::://:::;:   /  | |
       '---''   _..-'::::::::::::--.'  / /
              .' :./---.___ .-'  /    /_/
             /  .'/        '   .'
            /  ./        /::._/
           / :./        /   .'
          /::.'        /:.  /
         /_.'         /:::_/
        / /           |::/
      _/ /           _| /
     /__/           /__/
`,
  lizard: String.raw`
                         .--:--:--.
              _..--.__.':::://:::::'--.__
         _.-':::::/::/::::::/::::::;:::::'-._
     _.-'  .---.::|::::::;;:::::;:::::::::;:::''--.
    <__..-'  o  \_::::::::::::;::::::;:::::::::::'---.__
       '----:--.' '---:;:::::;;:::::::::;;:::::::::.---'
          '----:.___.'/:::'-.___::_:_.-':;;::/--'--'
                   .-'/::/         \:::::\_.'
                .-'::::.'           \::::.\
               /:::_.-'              '.___:|
              /::.'                       \:\
             /:./                          \:\
           _/::/                            \::\_
          /_/-'                              '-\_\
`,
  bird: String.raw`
           /\                              _
          /::\                           .'/
         /:/\:\        /\              .'/ /
        /:// \:\  _..-'::\_          .'// /
       /://   \:'':/://::::\_     _.'::/ /
      /:/     <o'//::::::/:/\'---'::::/ /
  ___/.'    .-'_'____//:::/:::\:::::// .'
  \___.---'/__/''---:::::::/::::::::/ /
          / .'   _.'\:::/::::::::::' /
          ''   .'  __\':::::////::.'
               '--'  .'\::::::_.-'
                    /_/ '--::-'
                   __\   __\
                  /_.'  /_.'
`,
  mutant: String.raw`
                      _..---.
          __         /::://::\
        .'//\_    .-' .o |:._ \
     .-'::/:/ '-.'   _;__/:/\_/
    /_--._/     \   /:/:/_/
      ) ::\      '--:---.'--.
     / .-._ \_.---'::/::/:::. '.
    / /     \___..-'/::::::/:_ \\
    '/             /:://:::/ \. \
             __..-':::::::/   \_ \
            /:::_..-::::::\    \_\
           /::./    '---._:\_
          /:../           '._\
         /:../               \:\
       _/___/                _\_\
      /__.'                 /___/
`,
  twoHeaded: String.raw`
             _..--.         .--.
            /::::/ \       /:://\
           <o;::/_.:|     <o;_:/|
            \_::|__.'      \__//
              |:::\_._.._._/::/
        .----''::::::;::::::::'--.
      .' .---.___:;:;;::::::::::  \
     /  /       /::::::::::::::::| \
    /_./     .-':::::///:::////:/ \ \
    '       / _..::::::::::::::/   \_\
           / .' /:::---:::::::'\    \_)
          /_/  /::/     '---.\::\
              /:./            \::\
             /::/              \::\
           _/__/_              _\__\
          /_____.'            /_____\
`,
  crowd: String.raw`
            _.._                      .---.
           /:::/\        .---.       /://:\
           |:.|_/       /:/:::\      |:|.:/
            |_/        <o::/_.|       \:_/
        .---''--.        \__/_/    .--'::'--.
       /  _:::_  \     .-'----'-.  /  .::  . \
      / .'|:::|\  \   /  .::::.  \/ .'|:::| \ \
     /_/  |::/| \_/  / .|::::::|. \/_/|:/::\ \_\
          /-==\      \_|::///::|_/    '---'
         / / \ \       '---=---'      / / \ \
        /_/   \_\       / / \ \      /_/   \_\
       / /     \ \     /_/   \_\    /_/     \_\
      /_/       \_\   / /     \ \  /_/       \_\
     /__/       \__\ /_/       \_\/__/        \__\
`,
  swarm: String.raw`
                       /\  .-.
                  _.../::\/:: \
            _.--'':;;/.o_;/'-.'     .--.
      __.--'::://::::\_____.-' _.-'/:::/\
   <o_/:::/::::;:::_:_.--'---.__  <o__:/.'-._____
     '--\_---.__.-'\:::/\::::._--''\_/-'\__/\/
        /_/          \__/ '--'     ___
                          .---. .-':::\_
                       .-'/:::/\/:::/  |'---.__
                   .--<.o/:::/\__/::/ .'---.  '\
                  (_____/--._/    '--'      \  /
                       /_/       \_\         ''
`,
  crawlerPack: String.raw`
                              .--------.
              .--------.    _/::[::]:::|
            _/::[::]:::|   [o_]==:==:==/
           [o_]==:==:==/     '---.---'
             '---.---'          /_/ \_\
                /_/ \_\        /_/   \_\
              _/_/   \_\
                                .--------.
                              _/::[::]:::|
                             [o_]==:==:==/
                               '---.---'
                                  /_/ \_\
                                 /_/   \_\
`,
  insect: String.raw`
                        /\          .-.
                /\     /::\       .'::/
         /\    /::\   /:://\    .':///
        /::\  /:://\_/:://::'-.'::::/
       /:o_ \/:://:::::::::::::::;:/--.
  _.-'<__:_/:////:::::::::/;::::::/-. :\
 /_\     \:::::://::::;::::////::/   \:\
          '---.::::::/:::::::::-'     \:\
        __/:::/\___.'-.___.-'\::\__    \:\
       /::_.-' /::/    \::\   '._::\    '.
     _/:.'   _/::/      \::\     \::\
    /__/    /__:.'       \__:._   \__\__
                         /____/    '---'
`,
  tentacles: String.raw`
         _..---.._                     _..._
       .':::::::::'\_              .--'::::::'--.
      /::/''---.:::\ \            /::/---.--._ /
     /_.''      \:::\ \          /::/   / /  ''
                 \:::\ \        /::/   / /
         .-''-.   \:::\ \_..--'/::/   / / .-''-.
       .'::::::'-._\:::\::::::/::/  _/ /.'::::::\
      /::/''''\::::::/:::::::;:::/.-'::'::/''''\::\
     / .'      '._::_::::;:::::::;::::::/      '. \
    /_/            \::::;:::::;:::::::_.'         \_\
                    |::::/::::::/::::|
                  _.':::/:::/::/:::::'._
                _/:::::/:::/::::::::::::\_
               /___:::;:::/:::::::;::::___\
`,
  mechanicalBeast: String.raw`
                    _..---------.._
              .----'[==|===|===|==]'--.
          __ /=====/[::|:::|:::|::]===:\
        _/::[=++==/]_[._|_._|_._|_.]===:\_
   .---[==::]==[=]----{+|++|++|++|+}----=]
  [o:]  [__:_]_/      \--+--+--+--+-.-'
   '---'  '---'       /+=\_     /+=\_
                    .'/[+]/_    \[+] \
                   / /::/:::|    \::\ \
                  /_/_./ /:/      \__\ \
                 /:_.' _/:/        /::/
                /:_/ _/__/    _..-'/_:/
              _/::/          /_:_-/::\
             /___/                \___\
`,
  robot: String.raw`
                    _..----.._
                  .'[=:==:=::]'\
                 [o==++==+==|::]
                  '[___:___]-.'
                     |+::+|
             .-------[====]--------.
          .-'::[::]::/++++\::[::]::'-.
         /:_..-'--[|=|::::|=|]'--._::\
        /_.'/     [|=|++++|=|]     \'.\
       [_]/       [|=|::::|=|]      \[_]
                   '---++---'
                   /[+]/\[+]\
                  /:::/  \:::\
                 /:::/    \:::\
                _/__/_     \__\_
               [_____/     \_____]
`,
  turret: String.raw`
                         _..---.._
                      _.'[==+==]::\
                     /===|::o::|===\
       ________  __ [o==:|=====|:==:]
   <==|________||__|[===:[:::::]:===]
       '--------'  /'---:--===--:---'
                    /--:|[::]|:--\
                   [::_:|[::]|:_::]
                      .'[==]'.
                 _..-'::/::\::'-.._
                /:::[==|::::|==]:::\
               /:::/___|::::|___\:::\
              [___:____|____|____:___]
`,
  arm: String.raw`
                    .----.
           _..-----[==::==]--------.
          /[=::]=:[|:o:==|]===:[::]\.
         / /::/   '------'      \::/ \
        / /::/                    \::\ \
     .-'--:--'-.                   \::\ \
    /::_|:::|_::\                  [::]==]
   [__]/'---'\[__]                  |::|#|
       \_/ \_/                      |::|#|
                                    |::|#|
                                    |::|#|
                                  .-[::]#]-.
                                 [____:_____]
`,
  unknown: String.raw`
                   _..----.._
                .-'::::::::::'-.
               /:::::/:::\::::::\
              /:::::/_.._\::::::|
              \:::/:::##:::\:::'/
               '.:\___##___/::.'
             _.-':::''--'':::'-._
          .-'::/::::::::::::::::::'-.
         /::::/:::::://////::::::::::\
        /::::/:::::::://///:::::\:::::\
       /____/::::::://////:::::::\_____\
             \:::::::::::::::::::/
              '-----------------'
`,
  blast: String.raw`
        \         .         /
      .  \        |        /  .
          '.      |      .'
   ---      \  .  |  .  /      ---
      '---.  \  \ | /  /  .---'
   -----------   \*/   -----------
      .---'  /  / | \  \  '---.
   ---      /  '  |  '  \      ---
          .'      |      '.
      '  /        |        \  '
        /         '         \
`,
};

export type EnemyPortrait = Exclude<keyof typeof combatPortraits, 'wanderer' | 'blast'>;

const enemyAppearances: Readonly<Record<string, readonly [EnemyPortrait, MessageId?]>> = {
  'snarling beast': ['mechanicalBeast'],
  'gaunt man': ['scavenger'],
  'strange bird': ['bird'],
  'two-headed creature': ['twoHeaded'],
  'shivering man': ['scavenger'],
  'man-eater': ['mutant'],
  scavenger: ['scavenger', 'event.expedition.encounter.scavenger.name'],
  lizard: ['lizard', 'event.expedition.encounter.lizard.name'],
  'feral terror': ['beast'],
  soldier: ['soldier', 'event.expedition.encounter.soldier.name'],
  sniper: ['soldier', 'event.expedition.encounter.sniper.name'],
  beast: ['beast', 'event.expedition.enemy.beast'],
  'cave lizard': ['mechanicalBeast', 'event.expedition.enemy.crawler'],
  thug: ['scavenger', 'event.expedition.enemy.thug'],
  madman: ['scavenger', 'event.expedition.enemy.madman'],
  vigilante: ['scavenger', 'event.expedition.enemy.vigilante'],
  'frail man': ['scavenger', 'event.expedition.enemy.frailMan'],
  'old man': ['scavenger', 'event.expedition.enemy.oldMan'],
  squatters: ['crowd', 'event.expedition.enemy.squatters'],
  lizards: ['crawlerPack', 'event.expedition.enemy.crawlerPack'],
  bird: ['bird', 'event.expedition.enemy.bird'],
  rats: ['swarm', 'event.expedition.enemy.rats'],
  veteran: ['soldier', 'event.expedition.enemy.veteran'],
  commando: ['soldier', 'event.expedition.enemy.commando'],
  youth: ['scavenger', 'event.expedition.enemy.youth'],
  squatter: ['scavenger', 'event.expedition.enemy.squatter'],
  deformed: ['mutant', 'event.expedition.enemy.deformed'],
  tentacles: ['tentacles', 'event.expedition.enemy.tentacles'],
  man: ['scavenger', 'event.expedition.enemy.man'],
  chief: ['scavenger', 'event.expedition.enemy.chief'],
  'beastly matriarch': ['beast', 'event.expedition.enemy.beastlyMatriarch'],
  'mechanical guard': ['robot'],
  'mechanical quadruped': ['mechanicalBeast'],
  'broken medic': ['robot'],
  'defence turret': ['turret'],
  'chitinous horror': ['insect', 'event.expedition.enemy.arthropod'],
  'chitinous queen': ['insect', 'event.expedition.enemy.insect'],
  operative: ['scavenger', 'event.expedition.enemy.operative'],
  researcher: ['scavenger', 'event.expedition.enemy.researcher'],
  'ancient beast': ['beast'],
  'automated turret': ['turret'],
  'unruly welder': ['arm'],
  'unstable prototype': ['robot'],
  'murderous robot': ['robot'],
  'unstable automaton': ['robot'],
  'malformed experiment': ['mutant'],
  'immortal wanderer': ['mutant'],
};

export function enemyAppearance(scene: EventScene) {
  const enemy = scene.enemy ?? '';
  const appearance = Object.hasOwn(enemyAppearances, enemy) ? enemyAppearances[enemy] : undefined;
  return {
    portrait: scene.enemyPortrait ?? appearance?.[0] ?? (scene.plural ? 'crowd' : scene.ranged ? 'soldier' : 'unknown'),
    nameId: appearance?.[1] ?? 'ui.native.combat.enemy',
  };
}
