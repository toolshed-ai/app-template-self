<#
    setup-microsoft.ps1 -- by hand, what the marketplace's New Tool builder does by itself:
    this tool's own Microsoft app for "Sign in with Microsoft", and (optional, -From) its
    own no-reply email for sign-in links and invites.

      & "C:\path\to\this-tool\scripts\setup-microsoft.ps1" -Site <site name> -Rg <resource group> -Name "<Tool name>"
      & "C:\path\to\this-tool\scripts\setup-microsoft.ps1" -Site ... -Rg ... -Name ... -From noreply-tool@yourcompany.com

    What it does (safe to run again):
      1. makes (or finds) the app registration <Name> -- multi-tenant, so work accounts from
         any company can sign in; the app's invite list still decides who gets in. Registers
         the site's sign-in return address(es);
      2. adds a new client secret and writes it straight onto the site (MS_CLIENT_SECRET, and
         NOTIFY_CLIENT_SECRET with -From) -- the secret is never shown on screen;
      3. sets MS_CLIENT_ID (and NOTIFY_FROM, NOTIFY_TENANT_ID, NOTIFY_CLIENT_ID with -From);
      4. only with -From, in Exchange Online: makes the shared mailbox (free, no licence)
         shown as "<Name> (no reply)", and lets ONLY this app send ONLY as that mailbox
         ("RBAC for Applications" -- no tenant-wide Mail.Send).

    Needs: az signed in (az login) to the tenant that should own the app; with -From, an
    Exchange admin sign-in when the browser opens. Run in a normal PowerShell window.
#>
param(
  [Parameter(Mandatory = $true)] [string] $Site,
  [Parameter(Mandatory = $true)] [string] $Rg,
  [Parameter(Mandatory = $true)] [string] $Name,
  [string] $From = ""
)
$AppName = $Name
$Display = "$Name (no reply)"
$ErrorActionPreference = "Stop"
function Say ($m) { Write-Host $m }
function Die ($m) { Write-Host "`nRESULT: STOPPED -- $m" -ForegroundColor Red; Read-Host "Press Enter to close" | Out-Null; exit 1 }
# Windows PowerShell 5 turns anything az writes to its error stream into a script-stopping
# error when ErrorActionPreference is Stop -- so az calls run with Continue, and a failed
# call just returns nothing (the caller decides what that means).
function AzOut { $p = $ErrorActionPreference; $ErrorActionPreference = "Continue"
  try { $o = & az @args 2>$null } finally { $ErrorActionPreference = $p }
  if ($LASTEXITCODE -ne 0) { return $null }; return ($o -join "`n") }

if (-not (Get-Command az -ErrorAction SilentlyContinue)) { Die "the Azure CLI (az) is not installed." }
$tenant = AzOut account show --query tenantId -o tsv
if (-not $tenant) { Die "az is not signed in -- run: az login" }
$who = AzOut account show --query user.name -o tsv
Say "Signed in to Azure as $who (tenant $tenant)."
$hostName = AzOut staticwebapp show -n $Site -g $Rg --query defaultHostname -o tsv
if (-not $hostName) { Die "no site '$Site' in '$Rg' in this subscription." }
$custom = AzOut staticwebapp hostname list -n $Site -g $Rg --query "[].name" -o tsv
$hosts = @($hostName) + @(($custom -split "`n") | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^[a-z0-9.-]+$' })
$redirects = @($hosts | ForEach-Object { $_.Trim().ToLower() } | Select-Object -Unique | ForEach-Object { "https://$_/api/auth/microsoft/callback" })

# 1. The app registration: work accounts from any company may sign in (multi-tenant)
$appId = AzOut ad app list --display-name $AppName --query "[0].appId" -o tsv
if (-not $appId) {
  $appId = AzOut ad app create --display-name $AppName --sign-in-audience AzureADMultipleOrgs --query appId -o tsv
  if (-not $appId) { Die "could not make the app registration '$AppName' (are you an admin in this tenant?)." }
  Say "Made the app registration '$AppName' ($appId)."
} else { Say "App registration is there ($appId)." }
# Set name, audience and return addresses in one Microsoft Graph call (a JSON file avoids
# Windows quoting problems with az's own flags).
$objId = AzOut ad app show --id $appId --query id -o tsv
$body = @{ displayName = $AppName; signInAudience = "AzureADMultipleOrgs"; web = @{ redirectUris = $redirects } } | ConvertTo-Json -Depth 4 -Compress
$tmp = Join-Path $env:TEMP "tool-ms-app.json"
[IO.File]::WriteAllText($tmp, $body)
& az rest --method PATCH --uri "https://graph.microsoft.com/v1.0/applications/$objId" --headers "Content-Type=application/json" --body "@$tmp" -o none --only-show-errors
$ok = $LASTEXITCODE -eq 0
Remove-Item $tmp -ErrorAction SilentlyContinue
if (-not $ok) { Die "could not set the app's sign-in settings (return addresses tried: $($redirects -join ', '))." }
Say "Sign-in return address(es): $($redirects -join ', ')"
$spId = AzOut ad sp show --id $appId --query id -o tsv
if (-not $spId) { Start-Sleep -Seconds 5; $spId = AzOut ad sp create --id $appId --query id -o tsv }
if (-not $spId) { Die "could not make the app's service principal (its identity in the tenant)." }

# 2 + 3. A new secret, straight onto the site. Never printed.
$mailSet = @()
if ($From) { $mailSet = @("NOTIFY_FROM=$($From.ToLower())", "NOTIFY_TENANT_ID=$tenant", "NOTIFY_CLIENT_ID=$appId") }
$cur = (AzOut staticwebapp appsettings list -n $Site -g $Rg -o json | ConvertFrom-Json).properties
if ($cur.MS_CLIENT_ID -eq $appId -and $cur.MS_CLIENT_SECRET) {
  Say "The site already has this app's secret -- keeping it."
  if ($From) {
    $set = $mailSet; if (-not $cur.NOTIFY_CLIENT_SECRET) { $set += "NOTIFY_CLIENT_SECRET=$($cur.MS_CLIENT_SECRET)" }
    & az staticwebapp appsettings set -n $Site -g $Rg --setting-names @set -o none --only-show-errors
  }
} else {
  $sec = AzOut ad app credential reset --id $appId --append --display-name "site $Site" --years 2 --query password -o tsv
  if (-not $sec) { Die "could not add a client secret to '$AppName'." }
  $set = @("MS_CLIENT_ID=$appId", "MS_CLIENT_SECRET=$sec") + $mailSet
  if ($From) { $set += "NOTIFY_CLIENT_SECRET=$sec" }
  & az staticwebapp appsettings set -n $Site -g $Rg --setting-names @set -o none --only-show-errors
}
if ($LASTEXITCODE -ne 0) { Die "could not write the settings to the site." }
$sec = $null; $set = $null
Say "Site settings written: MS_CLIENT_ID, MS_CLIENT_SECRET$(if ($From) { ', NOTIFY_*' }) (secrets hidden)."
if (-not $From) {
  Say "`nRESULT: DONE -- 'Sign in with Microsoft' is on. (No -From: invites aren't emailed; people sign in with Microsoft.)"
  Read-Host "Press Enter to close" | Out-Null
  exit 0
}

# 4. Exchange: the mailbox, and send-as-only-this-mailbox
if (-not (Get-Module -ListAvailable ExchangeOnlineManagement)) {
  $a = Read-Host "The Exchange Online PowerShell module is needed. Install it now (for this Windows user)? y/n"
  if ($a -notmatch '^y') { Die "the ExchangeOnlineManagement module is required." }
  Install-Module ExchangeOnlineManagement -Scope CurrentUser -Force -AllowClobber
}
Import-Module ExchangeOnlineManagement
Say "Signing in to Exchange Online (a browser window opens)..."
Connect-ExchangeOnline -ShowBanner:$false
try {
  $mb = Get-Mailbox -Identity $From -ErrorAction SilentlyContinue
  if (-not $mb) {
    New-Mailbox -Shared -Name "$Name no-reply" -DisplayName $Display -PrimarySmtpAddress $From | Out-Null
    Say "Made the shared mailbox $From, shown as '$Display'."
  } else {
    if ($mb.DisplayName -ne $Display) { Set-Mailbox -Identity $From -DisplayName $Display; Say "Mailbox $From now shows as '$Display'." }
    else { Say "Mailbox $From is there ('$Display')." }
  }
  if ((Get-OrganizationConfig).IsDehydrated) { Say "Turning on organization customization (one time)..."; Enable-OrganizationCustomization }
  if (-not (Get-ServicePrincipal -Identity $appId -ErrorAction SilentlyContinue)) {
    New-ServicePrincipal -AppId $appId -ObjectId $spId -DisplayName $AppName | Out-Null
  }
  $scope = "$Name no-reply only"
  if (-not (Get-ManagementScope -Identity $scope -ErrorAction SilentlyContinue)) {
    try { New-ManagementScope -Name $scope -RecipientRestrictionFilter "PrimarySmtpAddress -eq '$From'" -ErrorAction Stop | Out-Null }
    catch { Die "Exchange is still turning on organization customization -- wait 30-60 minutes, then run this again." }
  } else { Set-ManagementScope -Identity $scope -RecipientRestrictionFilter "PrimarySmtpAddress -eq '$From'" }
  if (-not (Get-ManagementRoleAssignment -RoleAssignee $appId -Role "Application Mail.Send" -ErrorAction SilentlyContinue)) {
    New-ManagementRoleAssignment -App $appId -Role "Application Mail.Send" -CustomResourceScope $scope | Out-Null
  }
  Say "'$AppName' may send only as $From."
  $t = Test-ServicePrincipalAuthorization -Identity $appId -Resource $From -ErrorAction SilentlyContinue | Where-Object { $_.RoleName -eq "Application Mail.Send" }
  if ($t -and $t.InScope) { Say "Test: allowed." } else { Say "Test: not showing yet -- Exchange can take up to an hour before mail sends." }
} finally { Disconnect-ExchangeOnline -Confirm:$false -ErrorAction SilentlyContinue }

Say "`nRESULT: DONE -- 'Sign in with Microsoft' is on, and email comes from '$Display' <$From>."
Read-Host "Press Enter to close" | Out-Null
