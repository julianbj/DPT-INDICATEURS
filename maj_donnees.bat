@echo off
title Mise a jour des donnees - Indicateurs Departement d'Architecture
cd /d "%~dp0"

echo Regeneration des donnees du site en cours...
echo.

py scripts\export_data.py

if errorlevel 1 (
    echo.
    echo ERREUR : l'export a echoue, lis les messages ci-dessus.
) else (
    echo.
    echo Donnees mises a jour ^(version nominative + version publique^). Rafraichis la page du site ^(Ctrl+F5^).
)

echo.
pause
