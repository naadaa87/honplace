-- ─────────────────────────────────────────────
-- 005 · 구글 지도 사진 연결, 업체 인스타그램 게시물
-- 이미 schema.sql 로 테이블을 만든 데이터베이스에만 실행합니다.
-- (처음 만드는 경우에는 schema.sql 만 실행하면 됩니다.)
--
-- 실행 방법: Cloudflare 대시보드 → D1 → honplace-db → Console 에 붙여 넣고 Execute
-- CREATE ... IF NOT EXISTS 라서 두 번 실행해도 문제없습니다.
-- ─────────────────────────────────────────────

-- 지점 ↔ 구글 지도 장소 연결
-- 구글 약관상 저장해 둘 수 있는 값은 place ID 뿐이라, 이름·주소·사진은 저장하지 않고 볼 때마다 구글에서 불러옵니다.
-- status: ok(관리자가 확인함) | auto(이름이 맞아 자동 연결) | check(확인 필요, 사진 안 보임) | none(못 찾음) | off(쓰지 않음)
CREATE TABLE IF NOT EXISTS gplaces (
  space_id   TEXT PRIMARY KEY,
  place_id   TEXT,
  status     TEXT NOT NULL DEFAULT 'check',
  updated_at TEXT NOT NULL
);

-- 구글 요청 횟수 (하루 한도를 넘지 않게 셉니다)
-- kind: search(장소 찾기) | details(사진 목록) | photo(사진 한 장)
CREATE TABLE IF NOT EXISTS gcount (
  day  TEXT NOT NULL,
  kind TEXT NOT NULL,
  n    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);

-- 업체가 인스타그램에 올린 게시물 (주소만 저장하고, 인스타그램 공식 퍼가기로 보여 줍니다)
CREATE TABLE IF NOT EXISTS sns_posts (
  id         TEXT PRIMARY KEY,
  space_id   TEXT NOT NULL,
  url        TEXT NOT NULL,
  by         TEXT NOT NULL DEFAULT 'admin',   -- admin | host
  host_id    TEXT,
  sort       INTEGER NOT NULL DEFAULT 100,
  hidden     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sns_space ON sns_posts (space_id, hidden, sort);
