@echo off
chcp 65001 >nul
REM ============================================================================
REM sync_code.bat - Synchronisation manuelle du code (hors autosync.bat)
REM Role       : Commite les modifications locales et pousse la branche courante
REM              (dev ou validation) vers GitHub. Refuse le push auto sur master.
REM Prerequis  : Depot Git initialise, remote "origin" configure.
REM Execution  : Double-clic ou "cmd.exe /c sync_code.bat" depuis la racine du depot code.
REM ============================================================================
setlocal enabledelayedexpansion
cd /d "%~dp0"

if not exist ".git" (
    echo [ERREUR] Aucun depot Git trouve dans %~dp0
    pause
    exit /b 1
)

for /f "delims=" %%B in ('git rev-parse --abbrev-ref HEAD') do set "BRANCH=%%B"

if /I "%BRANCH%"=="master" (
    echo [BLOQUE] Vous etes sur la branche "master" (production^).
    echo Basculez sur "dev" ^(git checkout dev^) ou fusionnez via "validation" apres recette.
    pause
    exit /b 1
)

git remote get-url origin >nul 2>&1
if %errorlevel% neq 0 (
    echo [INFO] Aucun remote "origin" configure pour le moment.
    echo Creez le depot vide sur GitHub puis executez :
    echo   git remote add origin https://github.com/<USER>/<REPO>.git
    echo   git push -u origin --all
    pause
    exit /b 0
)

echo [INFO] Branche courante : %BRANCH%
git add -A
git diff-index --quiet HEAD --
if %errorlevel% neq 0 (
    git commit -m "WIP: sync %BRANCH% (%date% %time%)"
) else (
    echo [INFO] Aucune modification locale a commiter.
)

git fetch origin %BRANCH% >nul 2>&1
if %errorlevel% equ 0 (
    git show-ref --verify --quiet refs/remotes/origin/%BRANCH%
    if !errorlevel! equ 0 (
        git rebase origin/%BRANCH%
        if !errorlevel! neq 0 (
            git rebase --abort >nul 2>&1
            echo [CONFLIT] Rebase annule sur %BRANCH%. Resolvez manuellement.
            pause
            exit /b 1
        )
    )
)

git push -u origin %BRANCH%
if %errorlevel% neq 0 (
    echo [ERREUR] Echec du push vers origin/%BRANCH%.
    pause
    exit /b 1
)

echo [SUCCES] Branche "%BRANCH%" synchronisee avec GitHub.
pause
exit /b 0
