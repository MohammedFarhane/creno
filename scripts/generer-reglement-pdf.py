"""Régénère documents-club/reglement-interieur.pdf à partir du règlement en Markdown.

Petit outil hors de l'application : à lancer seulement si le règlement change.
Le PDF porte un en-tête et un pied de page répétés sur chaque page,
pour donner un vrai travail de nettoyage au code d'indexation.

Prérequis : Python 3 et la bibliothèque reportlab (pip install reportlab).
Usage, depuis la racine du projet :
    python scripts/generer-reglement-pdf.py apps/tools-server/tests/fixtures/reglement-interieur.md documents-club/reglement-interieur.pdf
"""
import re
import sys

from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

HEADER = "VerticalSquad Club · Règlement intérieur · Document fictif"


class NumberedCanvas(canvas.Canvas):
    """Canvas qui écrit « Page X sur Y » une fois le total connu."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved = []

    def showPage(self):
        self._saved.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._saved)
        for state in self._saved:
            self.__dict__.update(state)
            self._decorate(total)
            super().showPage()
        super().save()

    def _decorate(self, total):
        width, height = A4
        self.setFont("Helvetica", 8)
        self.setFillGray(0.35)
        self.drawString(20 * mm, height - 12 * mm, HEADER)
        self.line(20 * mm, height - 14 * mm, width - 20 * mm, height - 14 * mm)
        self.drawCentredString(width / 2, 10 * mm, f"Page {self._pageNumber} sur {total}")


def inline(text: str) -> str:
    text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)


def build(src: str, dst: str) -> None:
    lines = open(src, encoding="utf-8").read().split("\n")
    # Retire l'en-tête YAML
    if lines and lines[0].strip() == "---":
        end = lines.index("---", 1)
        lines = lines[end + 1 :]

    base = getSampleStyleSheet()
    body = ParagraphStyle("body", parent=base["Normal"], fontName="Helvetica",
                          fontSize=10.5, leading=15, alignment=TA_LEFT, spaceAfter=4)
    bullet = ParagraphStyle("bullet", parent=body, leftIndent=14, bulletIndent=4)
    h1 = ParagraphStyle("h1", parent=base["Title"], fontName="Helvetica-Bold",
                        fontSize=20, leading=24, spaceAfter=10)
    h2 = ParagraphStyle("h2", parent=base["Heading2"], fontName="Helvetica-Bold",
                        fontSize=13, leading=17, spaceBefore=14, spaceAfter=6,
                        keepWithNext=True)
    note = ParagraphStyle("note", parent=body, fontName="Helvetica-Oblique",
                          textColor="#444444", spaceAfter=10)

    story = []
    for raw in lines:
        line = raw.rstrip()
        if not line:
            continue
        if line.startswith("# "):
            story.append(Paragraph(inline(line[2:]), h1))
        elif line.startswith("## "):
            story.append(Paragraph(inline(line[3:]), h2))
        elif line.startswith("> "):
            story.append(Paragraph(inline(line[2:]), note))
        elif line.startswith("- "):
            story.append(Paragraph(inline(line[2:]), bullet, bulletText="•"))
        else:
            story.append(Paragraph(inline(line), body))
    story.append(Spacer(1, 6))
    story.append(Paragraph("Version 3 · 9 décembre 2026", note))

    doc = SimpleDocTemplate(
        dst, pagesize=A4,
        leftMargin=20 * mm, rightMargin=20 * mm, topMargin=22 * mm, bottomMargin=20 * mm,
        title="Règlement intérieur du VerticalSquad Club",
        author="VerticalSquad Club (fictif)",
        subject="Document fictif pour démonstration, version 3",
    )
    doc.build(story, canvasmaker=NumberedCanvas)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
