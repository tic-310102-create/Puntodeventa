<?php

declare(strict_types=1);

require_once __DIR__.'/../src/Config.php';
require_once __DIR__.'/../src/Database.php';
require_once __DIR__.'/../src/CryptoSigner.php';
require_once __DIR__.'/../src/LicenseRepository.php';

use KobraLicense\Config;
use KobraLicense\Database;
use KobraLicense\LicenseRepository;

Config::load(__DIR__.'/../.env');

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$clientIp = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';

// ============================================================================
// 1. ENDPOINTS API REST PARA KOBRA POS (JSON)
// ============================================================================
if (str_starts_with($uri, '/api/')) {
    header('Content-Type: application/json; charset=utf-8');

    if ($uri === '/api/v1/health') {
        echo json_encode(['ok' => true, 'service' => 'Kobra License Authority', 'server_time' => time()]);
        exit;
    }

    try {
        $pdo = Database::connection();
        $repo = new LicenseRepository($pdo);
        $rawBody = file_get_contents('php://input') ?: '{}';
        $input = json_decode($rawBody, true) ?: [];

        if ($uri === '/api/v1/licenses/activate' && $method === 'POST') {
            $key = trim((string) ($input['license_key'] ?? ''));
            $fp = trim((string) ($input['machine_fingerprint'] ?? ''));
            $label = trim((string) ($input['machine_label'] ?? 'PC-Windows'));
            $ver = trim((string) ($input['app_version'] ?? '1.0.0'));

            if ($key === '' || strlen($fp) < 16) {
                http_response_code(422);
                echo json_encode(['ok' => false, 'message' => 'Clave de licencia y huella de equipo son obligatorias.']);
                exit;
            }

            $res = $repo->activate($key, $fp, $label, $clientIp, $ver);
            http_response_code($res['http']);
            echo json_encode($res, JSON_UNESCAPED_UNICODE);
            exit;
        }

        if ($uri === '/api/v1/licenses/heartbeat' && $method === 'POST') {
            $key = trim((string) ($input['license_key'] ?? ''));
            $fp = trim((string) ($input['machine_fingerprint'] ?? ''));
            $label = trim((string) ($input['machine_label'] ?? 'PC-Windows'));
            $ver = trim((string) ($input['app_version'] ?? '1.0.0'));

            if ($key === '' || strlen($fp) < 16) {
                http_response_code(422);
                echo json_encode(['ok' => false, 'message' => 'Datos de sincronización incompletos.']);
                exit;
            }

            $res = $repo->heartbeat($key, $fp, $label, $clientIp, $ver);
            http_response_code($res['http']);
            echo json_encode($res, JSON_UNESCAPED_UNICODE);
            exit;
        }

        http_response_code(404);
        echo json_encode(['ok' => false, 'message' => 'Endpoint no encontrado.']);
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['ok' => false, 'message' => 'Error interno en servidor de licencias: '.$e->getMessage()]);
    }
    exit;
}

// ============================================================================
// 2. PANEL WEB PRIVADO DEL DUEÑO DE KOBRA POS
// ============================================================================
session_name('kobra_license_owner');
session_start();

$pdo = Database::connection();
$repo = new LicenseRepository($pdo);
$flash = $_SESSION['flash'] ?? null;
unset($_SESSION['flash']);

if ($uri === '/login' && $method === 'POST') {
    $email = trim((string) ($_POST['email'] ?? ''));
    $pass = (string) ($_POST['password'] ?? '');

    if (
        strcasecmp($email, Config::get('OWNER_EMAIL', 'dueno@kobrapos.mx')) === 0
        && hash_equals(Config::get('OWNER_PASSWORD', 'KobraMaster2026*'), $pass)
    ) {
        $_SESSION['owner_authenticated'] = true;
        header('Location: /');
        exit;
    }
    $_SESSION['flash'] = ['type' => 'error', 'text' => 'Credenciales de administrador incorrectas.'];
    header('Location: /');
    exit;
}

if ($uri === '/logout' && $method === 'POST') {
    session_destroy();
    header('Location: /');
    exit;
}

$isAuthed = ! empty($_SESSION['owner_authenticated']);

if ($isAuthed && $uri === '/actions' && $method === 'POST') {
    $action = (string) ($_POST['action'] ?? '');
    try {
        if ($action === 'create_license') {
            $created = $repo->createLicense([
                'customer_name' => $_POST['customer_name'] ?? 'Cliente Nuevo',
                'contact_phone' => $_POST['contact_phone'] ?? null,
                'plan_name' => $_POST['plan_name'] ?? 'Mensual Comercial',
                'monthly_fee' => (float) ($_POST['monthly_fee'] ?? 599),
                'paid_until' => $_POST['paid_until'] ?? date('Y-m-d', strtotime('+30 days')),
                'grace_days' => (int) ($_POST['grace_days'] ?? 3),
                'offline_lease_days' => (int) ($_POST['offline_lease_days'] ?? 5),
            ]);
            $_SESSION['flash'] = ['type' => 'ok', 'text' => "Licencia creada: {$created['license_key']}"];
        } elseif ($action === 'add_month') {
            $id = (int) $_POST['license_id'];
            $lic = $repo->findById($id);
            $updated = $repo->addMonthsPayment($id, 1, (float) ($lic['monthly_fee'] ?? 599), 'Renovación mensual');
            $_SESSION['flash'] = ['type' => 'ok', 'text' => "Pago registrado. Nueva vigencia: {$updated['paid_until']}"];
        } elseif ($action === 'set_date') {
            $id = (int) $_POST['license_id'];
            $newDate = (string) $_POST['paid_until'];
            $repo->updatePaidUntil($id, $newDate);
            $_SESSION['flash'] = ['type' => 'ok', 'text' => "Fecha de vencimiento actualizada a {$newDate}."];
        } elseif ($action === 'release_machine') {
            $id = (int) $_POST['license_id'];
            $repo->releaseMachine($id);
            $_SESSION['flash'] = ['type' => 'ok', 'text' => 'Equipo desvinculado. El cliente ya puede activar su nueva PC.'];
        } elseif ($action === 'toggle_status') {
            $id = (int) $_POST['license_id'];
            $lic = $repo->findById($id);
            $next = ($lic['status'] ?? 'active') === 'active' ? 'suspended' : 'active';
            $repo->setStatus($id, $next);
            $_SESSION['flash'] = ['type' => 'ok', 'text' => $next === 'suspended' ? 'Licencia suspendida.' : 'Licencia reactivada.'];
        }
    } catch (Throwable $e) {
        $_SESSION['flash'] = ['type' => 'error', 'text' => $e->getMessage()];
    }
    header('Location: /');
    exit;
}

$licenses = $isAuthed ? $repo->listAll() : [];
$events = $isAuthed ? $repo->recentEvents(15) : [];
$today = date('Y-m-d');
$activeCount = 0;
$boundCount = 0;
$mrr = 0.0;
foreach ($licenses as $l) {
    if ($l['status'] === 'active' && $l['paid_until'] >= $today) {
        $activeCount++;
        $mrr += (float) $l['monthly_fee'];
    }
    if (! empty($l['bound_fingerprint'])) {
        $boundCount++;
    }
}
?>
<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Kobra POS — Panel Central de Licencias</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen antialiased">
<?php if (! $isAuthed): ?>
  <div class="min-h-screen flex items-center justify-center p-6">
    <div class="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
      <span class="inline-block px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-bold mb-3">
        Panel Exclusivo del Proveedor
      </span>
      <h1 class="text-2xl font-extrabold text-white">Kobra License Authority</h1>
      <p class="text-sm text-slate-400 mt-1 mb-6">Control de suscripciones mensuales, pagos y equipos autorizados.</p>

      <?php if ($flash): ?>
        <div class="mb-4 p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-semibold">
          <?= htmlspecialchars($flash['text']) ?>
        </div>
      <?php endif; ?>

      <form method="POST" action="/login" class="space-y-4">
        <div>
          <label class="block text-xs font-bold uppercase text-slate-400 mb-1.5">Correo Propietario</label>
          <input type="email" name="email" required placeholder="dueno@kobrapos.mx"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <div>
          <label class="block text-xs font-bold uppercase text-slate-400 mb-1.5">Contraseña Maestra</label>
          <input type="password" name="password" required placeholder="••••••••••••"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>
        <button type="submit"
          class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-sm text-white shadow-lg cursor-pointer">
          Entrar al Panel de Licencias
        </button>
      </form>
    </div>
  </div>
<?php else: ?>
  <header class="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-20">
    <div class="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center font-extrabold text-white">K</div>
        <div>
          <h1 class="font-extrabold text-base text-white leading-none">Kobra POS • Servidor de Licencias</h1>
          <p class="text-xs text-slate-400 mt-0.5">Firmas digitales Ed25519 activas</p>
        </div>
      </div>
      <form method="POST" action="/logout">
        <button type="submit" class="px-3.5 py-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer">
          Cerrar Sesión
        </button>
      </form>
    </div>
  </header>

  <main class="max-w-7xl mx-auto p-6 space-y-6">
    <?php if ($flash): ?>
      <div class="p-4 rounded-2xl border text-sm font-semibold <?= $flash['type'] === 'ok' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200' : 'bg-rose-500/15 border-rose-500/40 text-rose-200' ?>">
        <?= htmlspecialchars($flash['text']) ?>
      </div>
    <?php endif; ?>

    <!-- KPIs Comerciales -->
    <div class="grid grid-cols-1 sm:grid-cols-4 gap-4">
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <p class="text-xs font-bold uppercase text-slate-400">Total Clientes</p>
        <p class="text-3xl font-extrabold text-white mt-1"><?= count($licenses) ?></p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <p class="text-xs font-bold uppercase text-emerald-400">Al Corriente</p>
        <p class="text-3xl font-extrabold text-emerald-400 mt-1"><?= $activeCount ?></p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <p class="text-xs font-bold uppercase text-indigo-400">PCs Vinculadas</p>
        <p class="text-3xl font-extrabold text-indigo-300 mt-1"><?= $boundCount ?></p>
      </div>
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <p class="text-xs font-bold uppercase text-amber-400">Ingreso Mensual (MRR)</p>
        <p class="text-3xl font-extrabold text-white mt-1">$<?= number_format($mrr, 2) ?></p>
      </div>
    </div>

    <!-- Formulario Emitir Nueva Licencia -->
    <form method="POST" action="/actions" class="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
      <input type="hidden" name="action" value="create_license" />
      <h2 class="font-bold text-sm uppercase tracking-wider text-indigo-400">+ Emitir Nueva Licencia para Cliente</h2>
      <div class="grid grid-cols-1 sm:grid-cols-6 gap-3">
        <input type="text" name="customer_name" required placeholder="Nombre del Negocio / Cliente *"
          class="sm:col-span-2 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white" />
        <input type="text" name="contact_phone" placeholder="Teléfono / WhatsApp"
          class="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white" />
        <input type="number" step="0.01" name="monthly_fee" value="599" placeholder="Mensualidad $"
          class="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white" />
        <input type="date" name="paid_until" value="<?= date('Y-m-d', strtotime('+30 days')) ?>"
          class="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white" />
        <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer">
          Generar Clave
        </button>
      </div>
    </form>

    <!-- Tabla de Licencias y Acciones en 1 Clic -->
    <div class="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
        <h2 class="font-bold text-base text-white">Suscripciones y Equipos Autorizados</h2>
        <span class="text-xs text-slate-400">Gracia: 3 días • Tolerancia sin internet: 5 días</span>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-sm text-left">
          <thead class="bg-slate-950/60 text-xs uppercase text-slate-400 font-bold">
            <tr>
              <th class="px-4 py-3">Clave / Cliente</th>
              <th class="px-4 py-3">Equipo Vinculado (Anticopia)</th>
              <th class="px-4 py-3">Pagado Hasta</th>
              <th class="px-4 py-3">Estado</th>
              <th class="px-4 py-3 text-right">Control Comercial</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-800">
            <?php foreach ($licenses as $lic):
                $isExpired = $lic['paid_until'] < $today;
                ?>
              <tr class="hover:bg-slate-800/40">
                <td class="px-4 py-3.5">
                  <div class="font-mono font-bold text-indigo-300 text-xs select-all"><?= htmlspecialchars($lic['license_key']) ?></div>
                  <div class="font-bold text-white mt-0.5"><?= htmlspecialchars($lic['customer_name']) ?></div>
                  <div class="text-xs text-slate-400">$<?= number_format((float) $lic['monthly_fee'], 2) ?>/mes <?= $lic['contact_phone'] ? '• '.htmlspecialchars($lic['contact_phone']) : '' ?></div>
                </td>
                <td class="px-4 py-3.5">
                  <?php if (! empty($lic['bound_fingerprint'])): ?>
                    <div class="font-semibold text-emerald-300 text-xs"><?= htmlspecialchars($lic['bound_machine_label'] ?: 'PC Vinculada') ?></div>
                    <div class="font-mono text-[11px] text-slate-400">ID: <?= htmlspecialchars(substr($lic['bound_fingerprint'], 0, 16)) ?>...</div>
                    <div class="text-[11px] text-slate-500">Últ. conexión: <?= htmlspecialchars($lic['last_heartbeat_at'] ?? '—') ?></div>
                  <?php else: ?>
                    <span class="px-2.5 py-1 rounded-full bg-slate-800 text-slate-400 text-xs font-semibold">Sin activar aún</span>
                  <?php endif; ?>
                </td>
                <td class="px-4 py-3.5">
                  <form method="POST" action="/actions" class="flex items-center gap-1.5">
                    <input type="hidden" name="action" value="set_date" />
                    <input type="hidden" name="license_id" value="<?= (int) $lic['id'] ?>" />
                    <input type="date" name="paid_until" value="<?= htmlspecialchars($lic['paid_until']) ?>"
                      class="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white" />
                    <button type="submit" title="Guardar fecha" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                      Fijar
                    </button>
                  </form>
                </td>
                <td class="px-4 py-3.5">
                  <?php if ($lic['status'] === 'suspended'): ?>
                    <span class="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold">Suspendida</span>
                  <?php elseif ($isExpired): ?>
                    <span class="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">Vencida</span>
                  <?php else: ?>
                    <span class="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">Activa</span>
                  <?php endif; ?>
                </td>
                <td class="px-4 py-3.5 text-right">
                  <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                    <form method="POST" action="/actions">
                      <input type="hidden" name="action" value="add_month" />
                      <input type="hidden" name="license_id" value="<?= (int) $lic['id'] ?>" />
                      <button type="submit" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer">
                        +1 Mes Pagado
                      </button>
                    </form>
                    <?php if (! empty($lic['bound_fingerprint'])): ?>
                      <form method="POST" action="/actions">
                        <input type="hidden" name="action" value="release_machine" />
                        <input type="hidden" name="license_id" value="<?= (int) $lic['id'] ?>" />
                        <button type="submit" class="px-2.5 py-1.5 rounded-lg border border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/10 text-xs font-bold cursor-pointer">
                          Liberar PC
                        </button>
                      </form>
                    <?php endif; ?>
                    <form method="POST" action="/actions">
                      <input type="hidden" name="action" value="toggle_status" />
                      <input type="hidden" name="license_id" value="<?= (int) $lic['id'] ?>" />
                      <button type="submit" class="px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 text-xs font-bold cursor-pointer">
                        <?= $lic['status'] === 'active' ? 'Suspender' : 'Reactivar' ?>
                      </button>
                    </form>
                  </div>
                </td>
              </tr>
            <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Bitácora Antirrobo -->
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
      <h3 class="font-bold text-sm uppercase tracking-wider text-slate-400">Bitácora de Auditoría y Eventos Antirrobo</h3>
      <div class="divide-y divide-slate-800 text-xs">
        <?php foreach ($events as $ev): ?>
          <div class="py-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span class="font-mono font-bold text-indigo-300"><?= htmlspecialchars($ev['license_key']) ?></span>
              <span class="mx-1.5 text-slate-600">•</span>
              <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold"><?= htmlspecialchars($ev['event_type']) ?></span>
              <span class="ml-2 text-slate-300"><?= htmlspecialchars($ev['details'] ?? '') ?></span>
            </div>
            <span class="text-slate-500 font-mono"><?= htmlspecialchars($ev['created_at']) ?></span>
          </div>
        <?php endforeach; ?>
      </div>
    </div>
  </main>
<?php endif; ?>
</body>
</html>
