# ClockWorks, un layout pour Herdr

Une seule barre latérale pour l’app desktop [Herdr](https://herdr.dev) : ce qui t’attend, puis tes spaces rangés en groupes, avec leurs agents et les sous-agents de chacun.

![ClockWorks](preview.png)

*[In English](README.md).*

## Ce que ça fait

- **Compteurs** par état : À valider, En cours, Silencieux, Terminés. Un clic n’affiche que ceux-là.
- **« Pour toi »** : les agents qui attendent une réponse et ceux qui ont fini, à un clic.
- **Groupes de spaces**, avec un nom, une couleur parmi 12 et une icône parmi 51. Tout se range par glisser-déposer ; un trait montre exactement où l’élément arrivera.
- **Sous-agents de Claude Code** en direct, avec ce qu’ils font. Un clic ouvre leur journal à côté du parent : consigne, outils, résultat. Un sous-agent terminé compte comme lu après 5 secondes à l’écran.
- **Limites de Claude Code** (5 heures, 7 jours) en bas, si tu les branches.
- Une **barre étroite** quand on la replie.

### Les états

| État | Quand |
|---|---|
| À valider | Herdr dit que l’agent est bloqué |
| En cours | il travaille ; un parent qui attend ses sous-agents n’est pas compté |
| Attend ses sous-agents | son tour est fini, ou il n’attend plus que des sous-agents |
| Silencieux | censé tourner, mais rien d’écrit depuis 5 min ; une longue commande suffit |
| Terminé | agent fini et pas encore lu, ou sous-agent fini depuis moins de 10 min et pas encore lu |
| En pause | la session attend ton prochain message |

## Prérequis

- L’app desktop Herdr. Testé avec la 0.1.21 (core 0.1.23) sous Linux. Les scripts sont écrits pour marcher sous macOS, mais **personne ne les y a encore essayés**. Windows n’est pas testé.
- `git` pour les noms de branches. `jq`, seulement pour les limites de Claude Code.

## Installer

```sh
git clone https://github.com/clockworksfr/herdr-layout.git
cd herdr-layout && ./install.sh
```

Pour l’afficher : `herdr-app do layout.switch --name clockworks`, ou choisis-le dans les réglages.

Le script copie `layouts/clockworks.*` et `mods/clockworks-side/` dans le dossier de Herdr (`$HERDR_APP_HOME`, sinon `~/.config/herdr-app`). Il ne change aucun réglage et laisse ton layout actuel affiché.

**Avec un agent dans Herdr**, demande-lui :

> Ajoute le layout de https://github.com/clockworksfr/herdr-layout en suivant « Layouts and mods other people made » dans l’AGENTS.md de Herdr.

Copier `layouts/` et `mods/` à la main suffit : seules les limites de Claude Code demandent une étape de plus.

## Limites de Claude Code

Claude Code ne donne ses limites qu’à une statusline. `quota.sh`, installé avec le mod, les enregistre dans `~/.claude/quota.json`. Rien ici ne modifie les fichiers de Claude Code : c’est à toi de le faire.

- **Tu as déjà une statusline.** Après la lecture de son entrée (souvent `input=$(cat)`), ajoute :

  ```sh
  printf '%s' "$input" | sh ~/.config/herdr-app/mods/clockworks-side/quota.sh
  ```

- **Tu n’en as pas.** Ajoute ceci à `~/.claude/settings.json` ; rien ne s’affiche dans Claude Code :

  ```json
  "statusLine": { "type": "command", "command": "sh ~/.config/herdr-app/mods/clockworks-side/quota.sh" }
  ```

**Plusieurs profils** (`CLAUDE_CONFIG_DIR`) : chacun a son `quota.json`, et la barre en montre un. Choisis-le à l’installation ; les mises à jour s’en souviennent :

```sh
QUOTA='~/.claude-autre/quota.json' ./install.sh
```

Sans cette étape, le pied affiche « non relevé » et tout le reste marche.

## Les groupes

Une nouvelle installation n’en a aucun. Clique « Nouveau groupe » sous la liste, ou clic droit sur un space > Groupe.

- **Ranger** : glisse un space sur un groupe ou entre ses spaces. Dépose-le sur « Sortir du groupe » pour l’en retirer. Glisse l’en-tête d’un groupe pour le déplacer. Un groupe replié s’ouvre si tu restes dessus.
- **Modifier** : clic droit sur un groupe pour le modifier, le replier ou le dissoudre. Dissoudre ne ferme aucun space.
- **Couleurs** : un space prend celle de son groupe, sauf si tu lui en choisis une dans son menu ; la dernière pastille rend celle du groupe.
- Un emoji au début d’un nom remplace l’icône.

Les options (ligne d’activité, délai de lecture, espaces, repères…) sont dans Réglages > Look.

## Mettre à jour, retirer

```sh
git pull && ./install.sh     # la version remplacée est gardée dans clockworks-backups/
```

```sh
herdr-app do layout.switch --name main
./uninstall.sh
```

Ferme d’abord les panneaux « Journal », et retire la ligne `quota.sh` de ta statusline. Si la fenêtre est inutilisable, `Ctrl+Alt+Maj+Échap` revient au layout de Herdr.

## Ce que le mod lit et exécute

- **Il lit** les sessions, conversations et journaux de sous-agents de Claude Code (`~/.claude*/sessions`, `~/.claude*/projects`) et le `quota.json` choisi. Une partie bornée de chaque fichier, sur cette machine seulement, sans jamais y écrire. Un profil rangé ailleurs que dans `~/.claude*` n’est pas vu.
- **Il exécute** ses scripts `probe.sh` et `journal.sh` avec `sh` ; `git rev-parse`, `symbolic-ref` et `rev-list` dans les dossiers de tes spaces ; `hc`, de Herdr, pour lister les machines et retrouver un terminal, et, seulement si tu cliques « Connecter » sur une machine réinstallée, pour la retirer puis la rajouter (`machine rm`, `machine add`). Pour un space distant, Herdr lance `git` sur l’autre machine.
- **Réseau** : aucun accès propre. Pas de `fetch`, pas de télémétrie ; un journal ne charge ni lien ni image.
- **Il enregistre** groupes, couleurs et lectures dans le `shared.json` de Herdr, et les replis dans le stockage local du mod.

## Limites

- Les sous-agents viennent de `records`, un champ de Herdr non documenté. S’il disparaît, la liste marche sans eux.
- Sous-agents, « Silencieux » et activité tirée des journaux n’existent que pour Claude Code, sur cette machine.
- Un agent ne se glisse pas : Herdr n’a pas de commande pour les ordonner, et en changer un de space demanderait un enchaînement de commandes que ce mod ne tente pas.
- Échap n’annule pas un glisser, car le terminal garde le clavier : relâche hors de la liste.
- `space.next` et `space.prev` suivent l’ordre de Herdr, pas celui des groupes.
- Les boîtes de dialogue de Herdr restent en anglais.

## Développement

`npm test` (Node 22.15 ou plus), puis `tests/check.sh`, qui construit chaque état avec `herdr-app check` dans un dossier jetable. `preview.png` est un rendu de navigateur sur des données fictives, par `tests/preview.js`. [RECIPE.md](RECIPE.md) décrit comment le refaire.

## Licence

Apache-2.0 : voir [LICENSE](LICENSE) et [NOTICE](NOTICE). Dérivé du layout `main` et du mod `sheet-side` de Herdr. Une partie des icônes vient de [Lucide](https://lucide.dev) (ISC).
