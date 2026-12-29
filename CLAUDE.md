# herdr-layout

Layout `cw-herdr` et mod `clockworks-side` pour l’app desktop Herdr (`herdr-app`, pas le TUI). Guide de l’app : `~/.config/herdr-app/AGENTS.md` et `herdr.d.ts`. Interface, code et documentation publique en anglais, avec le vocabulaire et la casse de Herdr.

## Structure

- `layouts/cw-herdr.json` : `main` de Herdr, avec une autre barre et les options `activity_line`, `read_after`, `terminals`, `group_shells`, `update_notice` et `check_updates`. Garder les ids de nœuds (`sidebar`, `sheet-left-margin`…) : le mod livré `sheet-tabs` les cherche.
- `mods/clockworks-side/` : un mod, trois blocs (`props.part` : `top`, `list`, `foot`) et un panneau (`journal`).
  - `logic.js` : toute la déduction, en fonctions pures, sans import de `herdr`.
  - `probe.js` + `probe.sh` : lecture des fichiers de Claude Code. `list.js` : le corps. `main.js` : haut et pied.
  - `shells.js` (pur) : terminaux sans agent (option `terminals` : `off`, `running`, `all`). `commandLabel` ne montre que le programme et une sous-commande d’une liste connue : ne jamais afficher un autre argument, ni le titre du panneau (le shell y écrit la commande entière). `kind` d’une ligne : `ask`, `task`, `server` (`SERVERS`, d’après le libellé), `open` (`INTERACTIVE`), `free`. Ces lignes restent hors de `buildTree`, donc de l’état des groupes ; seules celles qui attendent une réponse rejoignent « Needs you » et « For you », ajoutées dans `list.js`.
  - `asks.sh` (Linux) : le programme au premier plan lit-il le clavier (`wchan` et mode du terminal) ? `isQuestion` ne lit l’écran que si c’est possible. Ne garder que l’heure (`prober.asks`), jamais le texte. Il nomme aussi le programme au premier plan quand Herdr ne le voit pas (`prober.hidden`).
  - `motion.js` : hauteurs des lignes qui arrivent et partent. Une ligne de l’arbre est `{ el, key, height }` : tenir `height` égal à la hauteur dessinée, sinon elle est coupée.
  - `version.js` (pur) et `updates.js` : avis « Update available », seul accès réseau du mod (`fetch` de `VERSION` sur GitHub, une fois par jour au plus et jamais si l’option est coupée, sauf demande par un clic). N’en garder qu’un numéro `x.y.z`. `follow`, à chaque dessin : regarder dès que la fenêtre redevient visible, et servir l’interrupteur `check_updates`, qui tient lieu de bouton (Herdr n’en a pas pour un layout) et que le mod remet à `false` dans `settings.json`, seule écriture permise dans ce fichier. État partagé : `clockworks.update`. `update.sh` : `git pull --ff-only` puis `install.sh`, jamais autre chose dans le clone. Chemin du clone : `~/.config/herdr-app/clockworks-source`, écrit par `install.sh`.
  - `journal.js` (pur : analyse du journal, délai de lecture, `readRule` pour l’option `read_after`), `journal.sh` (lecture bornée), `panel.js` (le panneau, `openJournal`). État partagé : `clockworks.journals` (onglet → sous-agent montré), `clockworks.read` (sous-agent → heure de lecture).
  - `rich.js` (pur) : Markdown léger, code, commandes et sorties du journal en morceaux stylés. Fait une fois par version (`dress`, dans `show`), jamais au dessin. Texte non fiable : balayages linéaires, pas de `TextView` (liens et images).
  - `groups.js` (pur) : groupes, couleurs, icônes et effet d’un dépôt (`planSpace`, `planGroup`) ; `editor.js` : la fenêtre d’un groupe. État partagé : `clockworks.groups`, `clockworks.looks` (couleur et icône choisies à la main). Couleur d’un space : `looks`, sinon groupe, sinon `space.colors`. L’ordre dans un groupe est celui de Herdr, pas celui de la liste stockée. Ne jamais renommer un identifiant d’icône ou de couleur : ils sont enregistrés.
  - `space.colors` est lu aussi par les barres livrées, qui n’acceptent que les noms du thème et `#rrggbb` : les couleurs du mod (`orange`…) y sont écrites en hexadécimal, et l’attribution d’office se limite aux six du thème.
  - `drag.js` : glisser des spaces et des groupes, fait à la main (gpui-kit n’a pas de glisser interne à l’app). Règle : ce qui n’est pas annoncé (`over` nul) n’a pas d’effet, et l’inverse.
  - `spaces.js`, `menus.js`, `sidebar.js` : adaptés de `sheet-side` (livré, Apache-2.0).
  - `quota.sh` : écrit `<profil>/quota.json` depuis une statusline. Il est dans le mod pour suivre une copie à la main.
- `RECIPE.md`, `preview.png` : format de partage de Herdr. Dépôt public : données fictives partout, `design/` hors du dépôt.
- **Publier une mise à jour** : augmenter `mods/clockworks-side/VERSION` (la référence, lue par les autres sur `main`) et `package.json`, puis pousser. Sans cela, personne n’est averti. Un test vérifie qu’ils concordent.
- Scripts : sh POSIX, Linux et macOS (`stat` diffère).

## Vérifier

```sh
npm test                 # logique, rendu et clics sur un monde fictif, layout
tests/check.sh           # herdr-app check, puis un check par scénario de tests/fixture.js
tests/check.sh rail:list # un seul scénario
node tests/preview.js out.html ~/.config/herdr-app  # aperçu HTML approximatif (« cover » en plus : preview.png)
```

`herdr-app check` n’a aucune donnée (0 terminal, 0 space) et ne lit pas les layouts : d’où les scénarios et `layout.test.js`. Ne pas ouvrir une seconde fenêtre Herdr pour tester, elle partagerait les vrais spaces.

## Faits non évidents

Observés le 28/12/2026, Herdr core 0.1.23 :

- `herdr-core get <t> --json` donne `records` : `a…` pour un sous-agent, `b…` pour une commande en arrière-plan. La ligne disparaît à la fin.
- Un parent qui n’attend que ses sous-agents reste `working` dans Herdr. Son journal finit alors par un message `stop_reason: "end_turn"`.
- La date de modification d’un journal ne dit pas la dernière activité : Claude Code y ajoute des lignes de service au repos. Prendre l’horodatage du dernier message `user` ou `assistant`.
- `agent-<id>.meta.json` est réécrit à la fin (`finished: true`) : sa date de création n’est pas celle du départ, celle du `.jsonl` si.
- La consigne n’est pas toujours la première ligne d’un journal (des `attachment` avant), et le résultat est le plus souvent l’argument `message` de l’outil `SubagentHandback`. Un journal peut dépasser 250 Mo, surtout des lignes `api-request*`, à ignorer.
- Un `isFork` commence par la conversation de son parent : pas de consigne à montrer.
- `parentAgentId` y donne le parent d’un sous-agent imbriqué.
- Le `done` du thème est bleu, trop proche de Quiet : le mod prend `ansi10` (vert).
- Une zone `overflow_y_scrollbar` avec `max_h` prend toute cette hauteur, même presque vide : ne la rendre défilante que si le contenu déborde (`cards`, `SidebarMenu`).
- `run("space.new")` ne rend pas d’id : `adopt`, dans `list.js`, prend l’espace actif inconnu avant l’appel.
- Pendant un `sudo`, `foreground` est nul (processus de root) et le terminal passe pour un shell libre. `pid`, celui du shell, mène au terminal, donc au programme.
- Annuler une invite `sudo` par Ctrl+C compte dans `faillock` (trois bloquent le compte) : essayer avec un processus rendu illisible par `prctl(PR_SET_DUMPABLE, 0)`.
- `sudo` lance sa commande dans un autre pseudo-terminal, en root : `wchan` y est illisible et le terminal est en mode brut. Seul le texte de l’écran dit alors qu’une question est posée, et rien ne dit qu’on vient d’y répondre par Entrée.
- `cx.notify()` est refusé pendant `render`, `cx.timer.after` y est accepté.

Non vérifiés ici :

- `fetch` depuis la fenêtre : `herdr-app check` s’arrête avant toute réponse. Il n’a ni délai ni limite de taille : d’où `Range` et `cx.timer.after`.
- `tab.new` avec `argv` : l’AGENTS.md de Herdr dit que le programme tourne dans le shell interactif, qui reste ouvert ensuite.
- `pane.split` donne le clavier au nouveau panneau après coup : un `pane.focus` lancé juste après ne suffit pas. Le panneau le rend lui-même, par `handBack` dans `panel.js`.
- Un onglet garde son id au redémarrage : sinon `panel.js` se rabat sur l’unique panneau ouvert.
- `terminals()` expose `foreground` et `report` dans la fenêtre : des mods publiés s’en servent. Sans `foreground`, `probe.js` passe par `hc get` ; pour un terminal sans agent, seulement s’il est à l’écran, au plus toutes les 20 s.
- Sans `foreground`, un script lancé par `bash x.sh` peut passer pour un shell libre : seul `program.shell` le dit alors.
- Un sous-agent qui attend les siens sort de `records` : lu dans le mod `agents-tree`.
