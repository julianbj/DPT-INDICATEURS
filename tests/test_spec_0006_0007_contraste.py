"""SPEC-0006 CA-57 et SPEC-0007 CA-41 (révisions du 2026-11-24) : couleurs des tuiles d'alerte et des écarts,
définies par thème dans `style.css`, contraste WCAG 2.x d'au moins 4,5:1.

La feuille de style est lue telle quelle ; `var(--…)` et `color-mix(in srgb, …)` sont résolus ici, pour le
thème clair (`:root` hors `@media (prefers-color-scheme: dark)`) puis pour le thème sombre (mêmes variables,
redéfinies par ce bloc).
"""

import re

import pytest

from indicateurs.livrables import DOSSIER_SITE

STYLE = re.sub(
    r"/\*.*?\*/",
    "",
    (DOSSIER_SITE / "style.css").read_text(encoding="utf-8"),
    flags=re.DOTALL,
)
ENTETE_SOMBRE = "@media (prefers-color-scheme: dark)"
SEUIL = 4.5


def _themes() -> tuple[str, str]:
    """(règles hors blocs sombres, contenu des blocs sombres), par appariement d'accolades."""
    hors: list[str] = []
    sombre: list[str] = []
    reste = STYLE
    while ENTETE_SOMBRE in reste:
        debut = reste.index(ENTETE_SOMBRE)
        hors.append(reste[:debut])
        ouverture = reste.index("{", debut)
        position, profondeur = ouverture + 1, 1
        while profondeur:
            profondeur += {"{": 1, "}": -1}.get(reste[position], 0)
            position += 1
        sombre.append(reste[ouverture + 1 : position - 1])
        reste = reste[position:]
    hors.append(reste)
    return "".join(hors), "".join(sombre)


def _variables(regles: str) -> dict[str, str]:
    variables: dict[str, str] = {}
    for bloc in re.findall(r":root\s*\{(.*?)\}", regles, re.DOTALL):
        for nom, valeur in re.findall(r"--([a-z0-9-]+)\s*:\s*([^;]+);", bloc):
            variables[nom] = valeur.strip()
    return variables


def _melange(a: str, part: float, b: str) -> str:
    x = [int(a[i : i + 2], 16) for i in (1, 3, 5)]
    y = [int(b[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(
        f"{round(u * part + v * (1 - part)):02X}" for u, v in zip(x, y, strict=True)
    )


def _resoudre(expression: str, variables: dict[str, str]) -> str:
    expression = expression.strip()
    if re.fullmatch(r"#[0-9A-Fa-f]{6}", expression):
        return expression.upper()
    if expression in ("black", "white"):
        return "#000000" if expression == "black" else "#FFFFFF"
    variable = re.fullmatch(r"var\(--([a-z0-9-]+)\)", expression)
    if variable:
        return _resoudre(variables[variable.group(1)], variables)
    melange = re.fullmatch(
        r"color-mix\(in srgb,\s*(.+?)\s+(\d+)%,\s*(.+)\)", expression
    )
    assert melange, f"couleur non résolue : {expression}"
    return _melange(
        _resoudre(melange.group(1), variables),
        int(melange.group(2)) / 100,
        _resoudre(melange.group(3), variables),
    )


def _luminance(hexa: str) -> float:
    canaux = [int(hexa[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in canaux]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def _contraste(a: str, b: str) -> float:
    clair, fonce = sorted((_luminance(a), _luminance(b)), reverse=True)
    return (clair + 0.05) / (fonce + 0.05)


def _regles(selecteur: str, feuille: str) -> str:
    corps: list[str] = []
    for selecteurs, declarations in re.findall(r"([^{}]+)\{([^{}]*)\}", feuille):
        if selecteur in (s.strip() for s in selecteurs.split(",")):
            corps.append(declarations)
    return "\n".join(corps)


def _fond_de_survol(regles: str) -> str:
    trouves = re.findall(
        r"(?<![-\w])background(?:-color)?:\s*([^;]+);",
        _regles(".tuile-cliquable:hover", regles),
    )
    assert trouves, "fond de survol de .tuile-cliquable:hover introuvable"
    return str(trouves[-1])


def _theme(nom: str) -> tuple[dict[str, str], str]:
    clair, sombre = _themes()
    variables = _variables(clair)
    if nom == "sombre":
        return variables | _variables(sombre), clair + sombre
    return variables, clair


# SPEC-0006 CA-57
@pytest.mark.parametrize("theme", ["clair", "sombre"])
def test_tuile_alerte_contraste_suffisant_dans_chaque_theme(theme: str) -> None:
    variables, regles = _theme(theme)
    assert "tuile-alerte" in variables, "--tuile-alerte non définie"
    alerte = _resoudre("var(--tuile-alerte)", variables)
    fonds = {
        "surface": _resoudre("var(--neutre-surface)", variables),
        "fond": _resoudre("var(--neutre-fond)", variables),
        "survol": _resoudre(_fond_de_survol(regles), variables),
    }
    for nom, fond in fonds.items():
        assert _contraste(alerte, fond) >= SEUIL, (theme, nom, alerte, fond)
    if theme == "sombre":
        bordeaux = _resoudre("var(--bordeaux)", variables)
        assert _luminance(alerte) > _luminance(bordeaux), (alerte, bordeaux)


# SPEC-0006 CA-57
def test_variable_tuile_inactifs_retiree() -> None:
    assert "--tuile-inactifs" not in STYLE


# SPEC-0007 CA-41
@pytest.mark.parametrize("theme", ["clair", "sombre"])
@pytest.mark.parametrize("variable", ["ecart-favorable", "ecart-defavorable"])
def test_couleurs_d_ecart_contraste_suffisant_dans_chaque_theme(
    theme: str, variable: str
) -> None:
    variables, _ = _theme(theme)
    assert variable in variables, f"--{variable} non définie"
    couleur = _resoudre(f"var(--{variable})", variables)
    for fond in ("neutre-surface", "neutre-fond"):
        valeur_fond = _resoudre(f"var(--{fond})", variables)
        assert _contraste(couleur, valeur_fond) >= SEUIL, (theme, fond, couleur)


# SPEC-0007 CA-41
def test_vert_favorable_clair_plus_sombre_et_rouge_defavorable_sombre_plus_clair() -> (
    None
):
    clair, _ = _theme("clair")
    sombre, _ = _theme("sombre")
    favorable = _resoudre("var(--ecart-favorable)", clair)
    assert _luminance(favorable) < _luminance(_resoudre("var(--vert-turquoise)", clair))
    defavorable = _resoudre("var(--ecart-defavorable)", sombre)
    assert _luminance(defavorable) > _luminance(_resoudre("var(--bordeaux)", sombre))
