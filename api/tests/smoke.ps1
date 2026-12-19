# Requires the Development API and a disposable PostgreSQL database with migrations.
param([string]$Base = 'http://127.0.0.1:5090/api/v1')
$ErrorActionPreference = 'Stop'
$a = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$b = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$anonymous = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Call($method, $path, $session, $status, $body = $null, $owner = '', $csrf = $true) {
    # PowerShell retains explicit headers in WebRequestSession; isolate each request.
    $null = $session.Headers.Remove('X-Minori-Request')
    $null = $session.Headers.Remove('X-Minori-Owner')
    $headers = @{}
    if ($csrf) { $headers['X-Minori-Request'] = '1' }
    if ($owner) { $headers['X-Minori-Owner'] = $owner }
    $args = @{ Method = $method; Uri = "$Base$path"; WebSession = $session; Headers = $headers; SkipHttpErrorCheck = $true }
    if ($null -ne $body) { $args.Body = ($body | ConvertTo-Json -Depth 20 -Compress); $args.ContentType = 'application/json' }
    $response = Invoke-WebRequest @args
    if ($response.StatusCode -ne $status) { throw "$method $path : expected $status, got $($response.StatusCode)" }
    if ($response.Content) { return ($response.Content | ConvertFrom-Json) }
}
$id = [guid]::NewGuid().ToString('N')
$password = 'Test-only-' + $id
# Uso privado: contrato anterior suspendido.
# $registration = @{email="test-a-$id@example.invalid"; alias="Cuenta A"; password=$password; confirmation=$password; adult=$true; terms=$true; privacy=$true; legalVersion="1.0"}
$registration = @{email="test-a-$id@example.invalid"; alias="Cuenta A"; password=$password; confirmation=$password}
$other = $registration.Clone(); $other.email = "test-b-$id@example.invalid"; $other.alias = 'Cuenta B'
$ownerA = ''; $ownerB = ''
try {
    $null = Call GET /health $anonymous 200
    $null = Call GET /auth/session $anonymous 401
    $null = Call POST /auth/register $anonymous 403 $registration '' $false
    <#
    $invalid = $registration.Clone(); $invalid.adult = $false
    $null = Call POST /auth/register $anonymous 400 $invalid
    $invalid = $registration.Clone(); $invalid.legalVersion = "0.4"
    $null = Call POST /auth/register $anonymous 400 $invalid
    #>
    $invalid = $registration.Clone(); $invalid.confirmation = "No-coincide-123"
    $null = Call POST /auth/register $anonymous 400 $invalid
    $ownerA = (Call POST /auth/register $a 200 $registration).user.id
    $ownerB = (Call POST /auth/register $b 200 $other).user.id
    if (!$ownerA -or !$ownerB -or $ownerA -eq $ownerB) { throw 'Invalid account IDs' }
    $null = Call GET /account $a 401 $null $ownerB
    $null = Call PATCH /account/alias $a 401 @{alias='No permitido'} $ownerB
    $null = Call DELETE /account $a 401 @{password=$password} $ownerB
    $null = Call PATCH /account/alias $a 200 @{alias='Alias A actualizado'} $ownerA
    $info = Call GET /account $a 200 $null $ownerA
    if ($info.profile.name -ne 'Alias A actualizado' -or $info.PSObject.Properties.Name -contains 'passwordHash') { throw 'Unexpected profile' }
    if ($info.PSObject.Properties.Name -contains 'evidence') { throw 'Legal evidence must not be exposed in private mode' }
    $infoB = Call GET /account $b 200 $null $ownerB
    if ($infoB.profile.name -ne 'Cuenta B') { throw 'Owner isolation failed' }
    $initial = Call GET /finance $a 200 $null $ownerA
    if ($initial.data.products.Count -ne 1 -or $initial.data.categories.Count -ne 56) { throw 'Initial portfolio incorrect.' }
    $cash = $initial.data.products[0].id
    $null = Call GET /finance $a 401 $null $ownerB
    $movement = @{id="income-$id"; productId=$cash; name='Ingreso ficticio'; description='Ingreso ficticio'; amount=@{currency='CLP';minor=125000}; date='2026-12-18'; kind='income';source='manual'}
    $cmd = @{revision=$initial.revision;kind='create-movement';transactions=@($movement)}
    $null = Call POST /finance/commands $a 401 $cmd $ownerB
    $saved = Call POST /finance/commands $a 200 $cmd $ownerA
    if ($saved.data.products[0].availableBalance.minor -ne 125000) { throw 'Server balance incorrect.' }
    $null = Call POST /finance/commands $a 409 $cmd $ownerA
    $otherState = Call GET /finance $b 200 $null $ownerB
    if ($otherState.data.transactions.Count -ne 0 -or $otherState.data.products[0].availableBalance.minor -ne 0) { throw 'Financial owner isolation failed.' }
    $null = Call POST /finance/commands $b 400 @{revision=$otherState.revision;kind='default-product';productId=$cash} $ownerB
    $null = Call POST /auth/logout $a 204 $null $ownerA
    $null = Call GET /auth/session $a 401
    $null = Call POST /auth/login $a 401 @{email=$registration.email; password='Invalid-Password-123'}
    $result = Call POST /auth/login $a 200 @{email=$registration.email; password=$password}
    if ($result.user.id -ne $ownerA) { throw 'Login returned unexpected user' }
    $reloaded = Call GET /finance $a 200 $null $ownerA
    if ($reloaded.data.transactions.Count -ne 1 -or $reloaded.data.products[0].availableBalance.minor -ne 125000) { throw 'Persistence after login failed.' }
    $cashProduct = $reloaded.data.products[0]
    $cashProduct.availableBalance.minor = 100000
    $cashProduct | Add-Member -NotePropertyName balanceReferenceDate -NotePropertyValue '2026-12-19' -Force
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='save-product';product=$cashProduct;reconcile=$true} $ownerA
    $card = @{id="card-$id";name='Tarjeta ficticia';country='CL';type='credit-card';source='manual';active=$true;creditBalances=@(@{currency='CLP';limitMinor=100000;usedMinor=1000;availableMinor=99000});cardBlocked=$true;cardDelinquency='overdue';billingMode='variable';paymentMode='business';billingDay=25;paymentDay=5;lastBillingDate='2026-11-25';nextBillingDate='2026-12-24';nextPaymentDueDate='2027-01-07'}
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='save-product';product=$card} $ownerA
    $start = (Get-Date).AddMonths(-1).ToString('yyyy-MM-dd')
    $subscription = @{id="sub-$id";name='Suscripción ficticia';direction='payable';currency='CLP';type='recurring';schedule=@{firstDate=$start;frequency=@{every=1;unit='month'};end=@{kind='indefinite'}};dueItems=@(@{id="due-$id";date=$start;amountMinor=5500;paidMinor=0})}
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='create-commitment';commitment=$subscription} $ownerA
    $reloaded = Call GET /finance $a 200 $null $ownerA
    $persistedCard = $reloaded.data.products | Where-Object id -eq $card.id
    if (!$persistedCard.cardBlocked -or $persistedCard.cardDelinquency -ne 'overdue') { throw 'Card statuses not persisted.' }
    $card.Remove('cardBlocked'); $card.cardDelinquency = 'current'
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='save-product';product=$card} $ownerA
    $persistedCard = $reloaded.data.products | Where-Object id -eq $card.id
    if ($persistedCard.cardBlocked -or $persistedCard.cardDelinquency -ne 'current') { throw 'Card unblock not persisted.' }
    if ($persistedCard.billingMode -ne 'variable' -or $persistedCard.paymentMode -ne 'business' -or $persistedCard.nextBillingDate -ne '2026-12-24') { throw 'Flexible card dates not persisted.' }
    if ($reloaded.data.products[0].availableBalance.minor -ne 100000 -or $reloaded.data.transactions.Count -ne 1) { throw 'Cash reconciliation changed movements.' }
    if ($reloaded.data.commitments[0].schedule.end.kind -ne 'indefinite') { throw 'Recurring schedule not persisted.' }
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='end-commitment';commitmentId=$subscription.id} $ownerA
    if (!$reloaded.data.commitments[0].schedule.end.date) { throw 'Subscription stop not persisted.' }
    $editable = @{id="edit-$id";name='Compromiso ficticio';direction='receivable';currency='CLP';type='balance';dueItems=@(@{id="editable-due-$id";date='2027-01-05';amountMinor=20000;paidMinor=0})}
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='create-commitment';commitment=$editable} $ownerA
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='link-movement';movementId=$movement.id;link=@{commitmentId=$editable.id;minor=1000;refund=$false}} $ownerA
    $editable.name='Compromiso editado'; $editable.dueItems[0].date='2027-02-05'; $editable.dueItems[0].amountMinor=25000
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='update-commitment';commitment=$editable} $ownerA
    $reloaded = Call GET /finance $a 200 $null $ownerA
    $saved = $reloaded.data.commitments | Where-Object id -eq $editable.id
    if ($saved.name -ne 'Compromiso editado' -or $saved.dueItems[0].date -ne '2027-02-05' -or $saved.dueItems[0].paidMinor -ne 1000) { throw 'Edited commitment not persisted.' }
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='delete-commitment';commitmentId=$editable.id} $ownerA
    $reloaded = Call GET /finance $a 200 $null $ownerA
    if (($reloaded.data.commitments | Where-Object id -eq $editable.id) -or $reloaded.data.transactions.Count -ne 1 -or $reloaded.data.transactions[0].commitmentLink -or $reloaded.data.products[0].availableBalance.minor -ne 100000) { throw 'Commitment deletion changed movement or balance.' }
    $deposit = @{id="deposit-$id";name='Cuenta ficticia';country='CL';type='depositary';source='manual';active=$true;availableBalance=@{currency='CLP';minor=0};creditBalances=@()}
    $line = @{id="line-$id";name='Linea ficticia';country='CL';type='credit-line';source='manual';active=$true;linkedDepositAccountId=$deposit.id;creditBalances=@(@{currency='CLP';limitMinor=50000;usedMinor=0;availableMinor=50000})}
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='save-product';product=$deposit;linkedLine=$line} $ownerA
    $overdraft = @{id="overdraft-$id";productId=$deposit.id;name='Gasto ficticio';description='Gasto ficticio';amount=@{currency='CLP';minor=-40000};date='2026-12-19';kind='expense';source='manual'}
    $reloaded = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='create-movement';transactions=@($overdraft)} $ownerA
    $reloaded = Call GET /finance $a 200 $null $ownerA
    if (($reloaded.data.products | Where-Object id -eq $deposit.id).availableBalance.minor -ne -40000 -or ($reloaded.data.products | Where-Object id -eq $line.id).creditBalances[0].availableMinor -ne 50000) { throw 'Overdraft persistence incorrect.' }
    $overdraft.id = "excess-$id"; $overdraft.amount.minor = -10001
    $null = Call POST /finance/commands $a 400 @{revision=$reloaded.revision;kind='create-movement';transactions=@($overdraft)} $ownerA
    $reset = Call POST /finance/commands $a 200 @{revision=$reloaded.revision;kind='reset'} $ownerA
    if ($reset.data.transactions.Count -ne 0 -or $reset.data.products[0].availableBalance.minor -ne 0) { throw 'Reset failed.' }
    $null = Call DELETE /account $a 400 @{password="wrong-password-123"} $ownerA
    $null = Call DELETE /account $a 204 @{password=$password} $ownerA
    $ownerA = ''
    $null = Call GET /auth/session $a 401
    $null = Call DELETE /account $b 204 @{password=$password} $ownerB
    $ownerB = ''
    Write-Host 'OK: health, CSRF, registration, session, owner isolation, logout, login and deletion.'
} finally {
    if ($ownerA) { try { $null = Call DELETE /account $a 204 @{password=$password} $ownerA } catch { Write-Warning 'Test account A could not be cleaned up.' } }
    if ($ownerB) { try { $null = Call DELETE /account $b 204 @{password=$password} $ownerB } catch { Write-Warning 'Test account B could not be cleaned up.' } }
}
