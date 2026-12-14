class_name UiProgress
extends RefCounted
## Fenêtres et lignes d'interface du module (appelées par Ui ; ui = le nœud Ui, avec ui._row, ui._col, ui._button, ui._open, ui.modal_body…).


## Lignes ajoutées à la fenêtre Village.
static func village_rows(_ui) -> void:
	pass


## Lignes ajoutées à la fiche d'un villageois.
static func sheet_rows(_ui, _v: Villager) -> void:
	pass
