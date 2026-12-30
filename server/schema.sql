-- Esquema SGAD para MySQL 8+ (compatible con MariaDB 10.5+).
-- Se aplica con `npm run db:migrate`; es seguro ejecutarlo más de una vez.
-- Las fechas DATETIME se guardan siempre en UTC.
-- `seq` conserva el orden de inserción: el registro más reciente tiene el valor mayor.

-- ---------- Seguridad ----------
CREATE TABLE IF NOT EXISTS roles (
  id VARCHAR(50) NOT NULL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id VARCHAR(50) NOT NULL,
  permission_id VARCHAR(80) NOT NULL,
  position INT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(200) NOT NULL,
  job_title VARCHAR(200) NOT NULL,
  department VARCHAR(200) NOT NULL,
  department_code VARCHAR(20) NULL,
  country VARCHAR(20) NOT NULL,
  avatar_url TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
  user_id VARCHAR(100) NOT NULL,
  role_id VARCHAR(50) NOT NULL,
  position INT NOT NULL,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Contraseña y PIN de firma, solo como hash. Un usuario sin fila aquí no puede entrar.
CREATE TABLE IF NOT EXISTS user_credentials (
  user_id VARCHAR(100) NOT NULL PRIMARY KEY,
  password_hash VARCHAR(255) NOT NULL,
  pin_hash VARCHAR(255) NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_user_credentials_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- token_hash es el SHA-256 del valor de la cookie; el valor original no se guarda.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY ix_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Intentos de contraseña y de PIN, para que el bloqueo no se pierda al reiniciar el servidor.
-- key_hash es el SHA-256 de la cuenta o la dirección de red.
CREATE TABLE IF NOT EXISTS auth_attempts (
  key_hash CHAR(64) NOT NULL PRIMARY KEY,
  attempts INT NOT NULL,
  reset_at DATETIME(3) NOT NULL,
  KEY ix_auth_attempts_reset (reset_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Catálogos ----------
-- Procesos que cada persona crea para sus propias acciones; no hay una lista común. Las acciones guardan
-- una copia del nombre. Reemplaza a la tabla `processes` de versiones anteriores, que ya no se usa.
CREATE TABLE IF NOT EXISTS user_processes (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL,
  name VARCHAR(255) NOT NULL,
  UNIQUE KEY uq_user_processes_name (user_id, name),
  CONSTRAINT fk_user_processes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS areas (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NULL,
  UNIQUE KEY uq_areas_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sites (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS benefit_types (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_types (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(200) NOT NULL,
  short_name VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  document_code VARCHAR(50) NOT NULL,
  document_revision VARCHAR(50) NOT NULL,
  badge_color VARCHAR(20) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  has_custom_template BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_action_types_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Configuración (una sola fila, id = 1) ----------
CREATE TABLE IF NOT EXISTS folio_config (
  id TINYINT NOT NULL PRIMARY KEY,
  country_code VARCHAR(20) NOT NULL,
  area_code VARCHAR(20) NOT NULL,
  prefix VARCHAR(20) NOT NULL,
  year VARCHAR(10) NOT NULL,
  current_sequence INT NOT NULL,
  format_pattern VARCHAR(150) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS folio_area_sequences (
  area_code VARCHAR(20) NOT NULL PRIMARY KEY,
  sequence INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- sequence_key = TIPO::ÁREA, por ejemplo AP::SI
CREATE TABLE IF NOT EXISTS folio_type_area_sequences (
  sequence_key VARCHAR(50) NOT NULL PRIMARY KEY,
  sequence INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Los secuenciales de cada año que dejó de usarse; el año vigente está en las tablas anteriores
CREATE TABLE IF NOT EXISTS folio_year_history (
  year VARCHAR(10) NOT NULL PRIMARY KEY,
  country_code VARCHAR(20) NOT NULL,
  prefix VARCHAR(20) NOT NULL,
  area_sequences LONGTEXT NOT NULL,
  type_area_sequences LONGTEXT NOT NULL,
  closed_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS document_info (
  id TINYINT NOT NULL PRIMARY KEY,
  document_code VARCHAR(50) NOT NULL,
  document_revision VARCHAR(50) NOT NULL,
  institution_name VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Acciones ----------
-- Los nombres de personas, áreas y sedes son una copia del momento del registro
-- (documento oficial), por eso no llevan llave foránea a los catálogos.
CREATE TABLE IF NOT EXISTS actions (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(150) NOT NULL PRIMARY KEY,
  row_version INT NOT NULL DEFAULT 1,
  folio VARCHAR(100) NOT NULL,
  action_type_id VARCHAR(100) NULL,
  action_type_code VARCHAR(20) NULL,
  title VARCHAR(500) NOT NULL,
  process VARCHAR(255) NOT NULL,
  status VARCHAR(40) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  created_by_user_id VARCHAR(100) NULL,
  record_version VARCHAR(20) NOT NULL,
  document_code VARCHAR(50) NOT NULL,
  document_revision VARCHAR(50) NOT NULL,
  country VARCHAR(20) NOT NULL,
  area VARCHAR(20) NOT NULL,
  site VARCHAR(255) NOT NULL,
  tags JSON NOT NULL,
  custom_data JSON NULL,
  parent_action_folio VARCHAR(100) NULL,
  complementary_actions JSON NULL,
  -- 1.0 Situación actual
  s1_date VARCHAR(100) NOT NULL,
  s1_description TEXT NOT NULL,
  s1_related_processes JSON NOT NULL,
  s1_area VARCHAR(255) NOT NULL,
  s1_site VARCHAR(255) NOT NULL,
  s1_proponent_name VARCHAR(200) NOT NULL,
  s1_proponent_job_title VARCHAR(200) NOT NULL,
  s1_keywords JSON NOT NULL,
  -- 2.0 Situación propuesta
  s2_description TEXT NOT NULL,
  s2_expected_objective TEXT NOT NULL,
  s2_scope TEXT NOT NULL,
  s2_expected_result TEXT NOT NULL,
  s2_review_comments TEXT NULL,
  -- 3.0 Beneficios
  s3_benefits_summary TEXT NOT NULL,
  -- 4.0 Autorización
  s4_decision VARCHAR(5) NULL,
  s4_why_justification TEXT NOT NULL,
  s4_authorizer_name VARCHAR(200) NOT NULL,
  s4_authorizer_job_title VARCHAR(200) NOT NULL,
  s4_authorized_at DATETIME(3) NULL,
  s4_observations TEXT NULL,
  s4_rejection_reason TEXT NULL,
  -- 5.0 Implementación
  s5_general_progress DECIMAL(5,2) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_actions_folio (folio),
  KEY ix_actions_status (status),
  KEY ix_actions_area (area),
  CONSTRAINT fk_actions_type FOREIGN KEY (action_type_id) REFERENCES action_types (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_signatures (
  action_id VARCHAR(150) NOT NULL,
  -- Lugar del formato donde aparece: propuesta | auditado | autorizacion | implementacion_cierre
  -- | seguimiento_1 | seguimiento_2 | evaluacion_efectividad
  slot VARCHAR(40) NOT NULL,
  id VARCHAR(100) NOT NULL,
  stage VARCHAR(40) NOT NULL,
  user_id VARCHAR(100) NOT NULL,
  user_name VARCHAR(200) NOT NULL,
  job_title VARCHAR(200) NOT NULL,
  signed_at DATETIME(3) NOT NULL,
  time_zone VARCHAR(100) NOT NULL,
  decision VARCHAR(60) NOT NULL,
  comment TEXT NULL,
  ip_address VARCHAR(64) NULL,
  content_hash VARCHAR(128) NOT NULL,
  version_number VARCHAR(20) NOT NULL,
  qr_payload TEXT NOT NULL,
  verification_code VARCHAR(150) NOT NULL,
  PRIMARY KEY (action_id, slot),
  KEY ix_action_signatures_user (user_id),
  CONSTRAINT fk_action_signatures_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_attachments (
  action_id VARCHAR(150) NOT NULL,
  section TINYINT NOT NULL,
  position INT NOT NULL,
  id VARCHAR(100) NOT NULL,
  name VARCHAR(500) NOT NULL,
  size VARCHAR(50) NOT NULL,
  uploaded_at DATETIME(3) NOT NULL,
  uploaded_by VARCHAR(200) NOT NULL,
  url TEXT NULL,
  PRIMARY KEY (action_id, section, position),
  CONSTRAINT fk_action_attachments_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_benefits (
  action_id VARCHAR(150) NOT NULL,
  position INT NOT NULL,
  id VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  type VARCHAR(255) NOT NULL,
  indicator TEXT NOT NULL,
  expected_value VARCHAR(255) NOT NULL,
  unit VARCHAR(100) NOT NULL,
  expected_evidence TEXT NOT NULL,
  PRIMARY KEY (action_id, position),
  CONSTRAINT fk_action_benefits_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_returns (
  action_id VARCHAR(150) NOT NULL,
  position INT NOT NULL,
  date VARCHAR(40) NOT NULL,
  returned_by VARCHAR(200) NOT NULL,
  reason TEXT NOT NULL,
  PRIMARY KEY (action_id, position),
  CONSTRAINT fk_action_returns_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_activities (
  action_id VARCHAR(150) NOT NULL,
  position INT NOT NULL,
  id VARCHAR(100) NOT NULL,
  consecutive_number INT NOT NULL,
  activity TEXT NOT NULL,
  description TEXT NOT NULL,
  responsible VARCHAR(255) NOT NULL,
  collaborators JSON NULL,
  planned_start_date DATE NULL,
  planned_end_date DATE NULL,
  real_start_date DATE NULL,
  real_end_date DATE NULL,
  progress_percentage DECIMAL(5,2) NOT NULL,
  status VARCHAR(30) NOT NULL,
  priority VARCHAR(20) NOT NULL,
  dependencies JSON NULL,
  delay_reason TEXT NULL,
  updated_by VARCHAR(200) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (action_id, position),
  CONSTRAINT fk_action_activities_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_attachments (
  action_id VARCHAR(150) NOT NULL,
  activity_position INT NOT NULL,
  position INT NOT NULL,
  id VARCHAR(100) NOT NULL,
  name VARCHAR(500) NOT NULL,
  size VARCHAR(50) NOT NULL,
  uploaded_at DATETIME(3) NOT NULL,
  uploaded_by VARCHAR(200) NOT NULL,
  url TEXT NULL,
  PRIMARY KEY (action_id, activity_position, position),
  CONSTRAINT fk_activity_attachments FOREIGN KEY (action_id, activity_position)
    REFERENCES action_activities (action_id, position) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_comments (
  action_id VARCHAR(150) NOT NULL,
  activity_position INT NOT NULL,
  position INT NOT NULL,
  id VARCHAR(100) NOT NULL,
  author VARCHAR(200) NOT NULL,
  text TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (action_id, activity_position, position),
  CONSTRAINT fk_activity_comments FOREIGN KEY (action_id, activity_position)
    REFERENCES action_activities (action_id, position) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6.0 Evaluación de efectividad
CREATE TABLE IF NOT EXISTS action_evaluations (
  action_id VARCHAR(150) NOT NULL PRIMARY KEY,
  description TEXT NOT NULL,
  result VARCHAR(60) NOT NULL,
  evaluated_indicators TEXT NOT NULL,
  expected_value TEXT NOT NULL,
  obtained_value TEXT NOT NULL,
  evidences_summary TEXT NOT NULL,
  evaluation_date VARCHAR(100) NOT NULL,
  verifier_name VARCHAR(200) NOT NULL,
  observations TEXT NULL,
  recommendations TEXT NULL,
  complementary_action_required BOOLEAN NOT NULL DEFAULT FALSE,
  complementary_action_folio VARCHAR(100) NULL,
  next_review_date VARCHAR(40) NULL,
  non_conformity_closed BOOLEAN NULL,
  CONSTRAINT fk_action_evaluations_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Correctiva: evaluaciones y seguimientos 1 y 2. La fecha y quien validó están en action_signatures.
CREATE TABLE IF NOT EXISTS action_followups (
  action_id VARCHAR(150) NOT NULL,
  position TINYINT NOT NULL,
  description TEXT NOT NULL,
  evidence TEXT NULL,
  complies BOOLEAN NOT NULL,
  PRIMARY KEY (action_id, position),
  CONSTRAINT fk_action_followups_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_observers (
  action_id VARCHAR(150) NOT NULL,
  position INT NOT NULL,
  user_id VARCHAR(100) NOT NULL,
  user_name VARCHAR(200) NOT NULL,
  user_email VARCHAR(200) NOT NULL,
  user_department VARCHAR(255) NOT NULL,
  role VARCHAR(30) NOT NULL,
  shared_by_user_id VARCHAR(100) NOT NULL,
  shared_by_user_name VARCHAR(200) NOT NULL,
  shared_at DATETIME(3) NOT NULL,
  note TEXT NULL,
  PRIMARY KEY (action_id, position),
  KEY ix_action_observers_user (user_id),
  CONSTRAINT fk_action_observers_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_signature_requests (
  action_id VARCHAR(150) NOT NULL,
  position INT NOT NULL,
  id VARCHAR(150) NOT NULL,
  stage VARCHAR(40) NOT NULL,
  user_id VARCHAR(100) NOT NULL,
  user_name VARCHAR(200) NOT NULL,
  user_job_title VARCHAR(200) NOT NULL,
  user_department VARCHAR(255) NOT NULL,
  requested_by_user_id VARCHAR(100) NOT NULL,
  requested_by_user_name VARCHAR(200) NOT NULL,
  requested_at DATETIME(3) NOT NULL,
  status VARCHAR(20) NOT NULL,
  signed_at DATETIME(3) NULL,
  note TEXT NULL,
  PRIMARY KEY (action_id, position),
  KEY ix_signature_requests_user (user_id, status),
  CONSTRAINT fk_signature_requests_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_change_requests (
  action_id VARCHAR(150) NOT NULL,
  position INT NOT NULL,
  id VARCHAR(100) NOT NULL,
  affected_section VARCHAR(255) NOT NULL,
  previous_value TEXT NOT NULL,
  proposed_value TEXT NOT NULL,
  justification TEXT NOT NULL,
  requester_id VARCHAR(100) NOT NULL,
  requester_name VARCHAR(200) NOT NULL,
  requested_at DATETIME(3) NOT NULL,
  approver_id VARCHAR(100) NULL,
  approver_name VARCHAR(200) NULL,
  resolved_at DATETIME(3) NULL,
  status VARCHAR(20) NOT NULL,
  resolution_notes TEXT NULL,
  evidence_name VARCHAR(500) NULL,
  PRIMARY KEY (action_id, position),
  CONSTRAINT fk_change_requests_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS action_history (
  action_id VARCHAR(150) NOT NULL,
  position INT NOT NULL,
  date VARCHAR(40) NOT NULL,
  user_name VARCHAR(200) NOT NULL,
  action VARCHAR(255) NOT NULL,
  details TEXT NOT NULL,
  PRIMARY KEY (action_id, position),
  CONSTRAINT fk_action_history_action FOREIGN KEY (action_id) REFERENCES actions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Auditoría y notificaciones ----------
CREATE TABLE IF NOT EXISTS audit_logs (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  timestamp DATETIME(3) NOT NULL,
  user_id VARCHAR(100) NOT NULL,
  user_name VARCHAR(200) NOT NULL,
  user_role VARCHAR(50) NOT NULL,
  action VARCHAR(100) NOT NULL,
  entity VARCHAR(100) NOT NULL,
  entity_id VARCHAR(150) NOT NULL,
  details TEXT NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  hash VARCHAR(128) NULL,
  KEY ix_audit_entity (entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- user_id = 'all' indica una notificación para todos los usuarios
CREATE TABLE IF NOT EXISTS notifications (
  seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL,
  title VARCHAR(500) NOT NULL,
  message TEXT NOT NULL,
  action_folio VARCHAR(100) NULL,
  type VARCHAR(20) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  link_section VARCHAR(100) NULL,
  KEY ix_notifications_user (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
