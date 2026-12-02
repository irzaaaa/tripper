<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
require __DIR__ . '/config.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $stmt = $pdo->query('SELECT id, trip_name, destination, country, days, budget, currency, created_at FROM demo_trips ORDER BY created_at DESC LIMIT 100');
    echo json_encode($stmt->fetchAll());
    exit;
}

if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!is_array($input)) {
        http_response_code(400);
        echo json_encode(['message' => 'A valid JSON request body is required.']);
        exit;
    }

    $tripName = trim((string)($input['tripName'] ?? ''));
    $destination = trim((string)($input['destination'] ?? ''));
    $country = trim((string)($input['country'] ?? ''));
    $days = filter_var($input['days'] ?? null, FILTER_VALIDATE_INT);
    $budget = filter_var($input['budget'] ?? null, FILTER_VALIDATE_FLOAT);
    $currency = strtoupper(substr(trim((string)($input['currency'] ?? 'PKR')), 0, 3));

    if ($tripName === '' || mb_strlen($tripName) > 100 || $destination === '' || mb_strlen($destination) > 120 || $country === '' || mb_strlen($country) > 100 || $days === false || $days < 1 || $days > 30 || $budget === false || $budget < 0) {
        http_response_code(422);
        echo json_encode(['message' => 'Please provide a valid trip name, destination, country, 1–30 days and non-negative budget.']);
        exit;
    }

    // Prepared statements keep user-provided values separate from SQL syntax.
    $stmt = $pdo->prepare('INSERT INTO demo_trips (trip_name, destination, country, days, budget, currency) VALUES (:trip_name, :destination, :country, :days, :budget, :currency)');
    $stmt->execute(['trip_name' => $tripName, 'destination' => $destination, 'country' => $country, 'days' => $days, 'budget' => $budget, 'currency' => $currency]);
    http_response_code(201);
    echo json_encode(['id' => (int)$pdo->lastInsertId(), 'message' => 'Demo trip saved to MySQL.']);
    exit;
}

header('Allow: GET, POST');
http_response_code(405);
echo json_encode(['message' => 'Method not allowed.']);
