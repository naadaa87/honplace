-- ─────────────────────────────────────────────
-- 006 · 회원·자리 등급·도장·한 줄 팁
-- 이미 schema.sql 로 테이블을 만든 데이터베이스에만 실행합니다.
-- (처음 만드는 경우에는 schema.sql 만 실행하면 됩니다.)
--
-- 실행 방법: Cloudflare 대시보드 → D1 → honplace-db → Console 에 붙여 넣고 Execute
-- 위쪽 CREATE 는 두 번 실행해도 괜찮습니다.
-- 맨 아래 ALTER 세 줄은 한 번만 실행됩니다. 두 번째 실행에서 'duplicate column' 오류가 나면 이미 적용된 것이니 무시하세요.
-- ─────────────────────────────────────────────

-- 회원. 이메일·전화번호는 받지 않습니다. 닉네임과 비밀번호(복원 불가능한 해시)만 저장합니다.
CREATE TABLE IF NOT EXISTS members (
  id          TEXT PRIMARY KEY,
  nick        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw          TEXT NOT NULL,                 -- pbkdf2$반복수$솔트$해시
  recovery    TEXT NOT NULL,                 -- 복구 코드의 해시
  points      INTEGER NOT NULL DEFAULT 0,
  level       INTEGER NOT NULL DEFAULT 1,
  stamps      INTEGER NOT NULL DEFAULT 0,
  streak      INTEGER NOT NULL DEFAULT 0,
  last_day    TEXT,                          -- 마지막으로 들른 날 (한국 시간)
  show_badge  INTEGER NOT NULL DEFAULT 1,    -- 게시판에 자리 표시
  show_rank   INTEGER NOT NULL DEFAULT 0,    -- 이달의 단골·명예석 명단에 닉네임 공개
  status      TEXT NOT NULL DEFAULT 'ok',    -- ok | blocked
  created_at  TEXT NOT NULL,
  last_login  TEXT
);

-- 로그인 세션 (쿠키 값의 해시만 저장)
CREATE TABLE IF NOT EXISTS msess (
  token       TEXT PRIMARY KEY,
  member_id   TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_msess_member ON msess (member_id);

-- 포인트 기록. (회원, 종류, 대상)이 같으면 한 번만 쌓입니다.
CREATE TABLE IF NOT EXISTS mpoints (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   TEXT NOT NULL,
  kind        TEXT NOT NULL,
  ref         TEXT NOT NULL,
  pts         INTEGER NOT NULL,
  day         TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  UNIQUE (member_id, kind, ref)
);
CREATE INDEX IF NOT EXISTS idx_mpoints_day ON mpoints (member_id, kind, day);
CREATE INDEX IF NOT EXISTS idx_mpoints_month ON mpoints (day);

-- 다녀왔어요 도장
CREATE TABLE IF NOT EXISTS mstamps (
  member_id   TEXT NOT NULL,
  space_id    TEXT NOT NULL,
  cat         TEXT,
  region      TEXT,                          -- '서울 마포구' 처럼 시·구
  city        TEXT,                          -- '서울'
  night       INTEGER NOT NULL DEFAULT 0,
  talk        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (member_id, space_id)
);

-- 플레이스 한 줄 팁 (바 좌석 이상, 도장 찍은 곳에만)
CREATE TABLE IF NOT EXISTS mtips (
  id          TEXT PRIMARY KEY,
  member_id   TEXT NOT NULL,
  space_id    TEXT NOT NULL,
  body        TEXT NOT NULL,
  hidden      INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  UNIQUE (member_id, space_id)
);
CREATE INDEX IF NOT EXISTS idx_mtips_space ON mtips (space_id, hidden);

-- 로그인 실패 기록 (비밀번호 대입 막기)
CREATE TABLE IF NOT EXISTS mfail (
  ip_hash     TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mfail ON mfail (ip_hash, created_at);

-- 글·답글·제보에 회원 표시 (회원이 쓴 경우에만 채워짐. 게시판에는 닉네임이 아니라 자리 등급만 보입니다)
ALTER TABLE posts ADD COLUMN member_id TEXT;
ALTER TABLE comments ADD COLUMN member_id TEXT;
ALTER TABLE submissions ADD COLUMN member_id TEXT;
