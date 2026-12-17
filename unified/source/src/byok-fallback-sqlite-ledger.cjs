'use strict';

// All methods run under the caller's BEGIN IMMEDIATE. The row is the source of
// the deltas: the same SQL statement that stores a receipt maintains both caps.
function prepareBudgetJournal(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS solio_byok_receipt (
      slot TEXT NOT NULL, id TEXT NOT NULL CHECK(length(id)=64 AND id NOT GLOB '*[^0-9a-f]*'),
      body TEXT NOT NULL CHECK(json_valid(body)),
      day TEXT AS (json_extract(body,'$.day')) NOT NULL
          CHECK(length(day)=10 AND date(day,'+0 days') IS day),
      phase TEXT AS (json_extract(body,'$.status')) NOT NULL CHECK(phase IN ('reserved','committed','released','subscription')),
      amount INTEGER AS (json_extract(body,'$.reservedMicros')) NOT NULL
          CHECK(json_type(body,'$.reservedMicros')='integer' AND
            ((phase='subscription' AND amount=0) OR (phase!='subscription' AND amount BETWEEN 1 AND 9007199254740991))),
      held INTEGER AS (CASE WHEN phase='reserved' THEN amount ELSE 0 END),
      spent INTEGER AS (CASE WHEN phase='reserved' THEN 0 ELSE json_extract(body,'$.chargedMicros') END) NOT NULL
          -- A charge stays within its reservation, except a recorded meter overrun: the provider
          -- billed more than quoted, so the real cost is kept and never less than the hold.
          CHECK(spent BETWEEN 0 AND 9007199254740991
            AND (phase='reserved' OR json_type(body,'$.chargedMicros')='integer')
            AND (phase!='released' OR spent=0)
            AND (json_type(body,'$.meterOverrun') IS NULL
              OR (json_type(body,'$.meterOverrun')='true' AND phase='committed'))
            AND (CASE WHEN json_type(body,'$.meterOverrun')='true' THEN spent>=amount ELSE spent<=amount END)),
      PRIMARY KEY(slot,id)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS solio_byok_by_day ON solio_byok_receipt(slot,day) WHERE phase!='subscription';
    CREATE INDEX IF NOT EXISTS solio_byok_unsettled ON solio_byok_receipt(slot,id) WHERE phase='reserved';
    CREATE TABLE IF NOT EXISTS solio_byok_period (
      slot TEXT NOT NULL, period TEXT NOT NULL,
      held INTEGER NOT NULL CHECK(typeof(held)='integer' AND held>=0),
      spent INTEGER NOT NULL CHECK(typeof(spent)='integer' AND spent>=0),
      CHECK(held+spent<=9007199254740991),
      PRIMARY KEY(slot,period)
    ) WITHOUT ROWID;
    CREATE TRIGGER IF NOT EXISTS solio_byok_book AFTER INSERT ON solio_byok_receipt WHEN NEW.phase!='subscription' BEGIN
      INSERT INTO solio_byok_period(slot,period,held,spent) VALUES
        (NEW.slot,NEW.day,NEW.held,NEW.spent),(NEW.slot,substr(NEW.day,1,7),NEW.held,NEW.spent)
      ON CONFLICT(slot,period) DO UPDATE SET held=held+excluded.held, spent=spent+excluded.spent;
    END;
    CREATE TRIGGER IF NOT EXISTS solio_byok_settle BEFORE UPDATE ON solio_byok_receipt BEGIN
      SELECT CASE WHEN OLD.slot!=NEW.slot OR OLD.id!=NEW.id OR OLD.day!=NEW.day OR OLD.amount!=NEW.amount
        OR OLD.phase!='reserved' OR NEW.phase='subscription'
        OR (NEW.phase='reserved' AND (json_type(OLD.body,'$.dispatchToken') IS NOT NULL
          OR json_type(NEW.body,'$.dispatchToken') IS NOT 'text' OR length(json_extract(NEW.body,'$.dispatchToken'))!=36
          OR json_type(NEW.body,'$.dispatchPid') IS NOT 'integer' OR json_extract(NEW.body,'$.dispatchPid') NOT BETWEEN 1 AND 2147483647
          OR json_extract(OLD.body,'$.rates') IS NOT json_extract(NEW.body,'$.rates')
          OR json_extract(OLD.body,'$.maxTokens') IS NOT json_extract(NEW.body,'$.maxTokens')))
        THEN RAISE(ABORT,'invalid_receipt_transition') END;
      UPDATE solio_byok_period SET held=held-OLD.held, spent=spent+NEW.spent
        WHERE NEW.phase!='reserved' AND slot=OLD.slot AND period IN (OLD.day, substr(OLD.day,1,7));
      SELECT CASE WHEN NEW.phase!='reserved' AND changes()!=2 THEN RAISE(ABORT,'missing_budget_period') END;
    END;
    CREATE TRIGGER IF NOT EXISTS solio_byok_keep_receipt BEFORE DELETE ON solio_byok_receipt BEGIN
      SELECT RAISE(ABORT,'immutable_receipt');
    END;
  `);
  const get = db.prepare('SELECT body FROM solio_byok_receipt WHERE slot=? AND id=?');
  const set = db.prepare(`INSERT INTO solio_byok_receipt(slot,id,body) VALUES(?,?,?)
    ON CONFLICT(slot,id) DO UPDATE SET body=excluded.body`);
  const balance = db.prepare('SELECT held AS reservedMicros, spent AS spentMicros FROM solio_byok_period WHERE slot=? AND period=?');
  // Cross-check independent day/month counters using at most 31 indexed rows.
  const monthFromDays = db.prepare(`SELECT COALESCE(SUM(held),0) AS held, COALESCE(SUM(spent),0) AS spent
    FROM solio_byok_period WHERE slot=? AND period BETWEEN ? AND ?`);
  const anyReceipt = db.prepare('SELECT 1 FROM solio_byok_receipt WHERE slot=? LIMIT 1');
  const hasRows = db.prepare("SELECT 1 FROM solio_byok_receipt WHERE slot=? AND phase!='subscription' AND day BETWEEN ? AND ? LIMIT 1");
  const hasPeriods = db.prepare('SELECT 1 FROM solio_byok_period WHERE slot=? LIMIT 1');
  const unsettled = db.prepare(`SELECT id,body FROM solio_byok_receipt WHERE slot=? AND phase='reserved' AND id>?
    ORDER BY id LIMIT ?`);

  return slot => {
    function readPeriod(period) {
      const row = balance.get(slot, period);
      if (!row) {
        const month = period.length === 7;
        if (hasRows.get(slot, month ? period + '-01' : period, month ? period + '-31' : period)) {
          throw new Error('missing_budget_period');
        }
        return {spentMicros: 0, reservedMicros: 0};
      }
      const {spentMicros, reservedMicros} = row;
      if (spentMicros < 0 || reservedMicros < 0 || !Number.isSafeInteger(spentMicros + reservedMicros)) {
        throw new Error('invalid_budget_period');
      }
      return {spentMicros, reservedMicros};
    }

    return {
      empty: () => !anyReceipt.get(slot) && !hasPeriods.get(slot),
      get: key => { const row = get.get(slot, key); return row ? JSON.parse(row.body) : null; },
      set: (key, entry) => set.run(slot, key, JSON.stringify(entry)),
      pending: (after, limit) => unsettled.all(slot, after, limit).map(row => [row.id, JSON.parse(row.body)]),
      totals(period) {
        const daily = readPeriod(period.day);
        const monthly = readPeriod(period.month);
        const check = monthFromDays.get(slot, period.month + '-01', period.month + '-31');
        if (check.spent !== monthly.spentMicros || check.held !== monthly.reservedMicros) {
          throw new Error('inconsistent_budget_periods');
        }
        return {...period, daily, monthly};
      },
    };
  };
}

module.exports = {prepareBudgetJournal};
