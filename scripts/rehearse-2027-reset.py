"""Rehearse the October snapshot in two disposable SQLite databases. No provider clients."""
import argparse
import hashlib
import pathlib
import sqlite3

SOURCE_HASH = '440284a06f1e136f128aee1e99b5ea3f9bd2ea349c48e498d3f21ecba165964b'
KEEP = set('''events event_accommodation_options event_accommodation_photos event_preliminary_settings
event_program_items merch_config merch_media merch_products schema_migrations transactional_email_control'''.split())
CLEAR = set('''admin_actions admin_operation_receipts admin_preferences admin_resource_versions arrival_invitations
attendance attendance_claims car_photos cars email_outbox event_arrivals event_live_judges event_payments
gallery_submissions legacy_event_member_presence live_car_photos live_category_state live_competition_cars
live_competition_state live_entries live_event_revisions live_judge_photos live_judge_score_audit live_judge_scores
live_public_votes mail_campaign_recipients mail_campaigns mailing_campaign_recipients mailing_campaigns
mailing_contact_sources mailing_contact_tags mailing_contacts mailing_delivery_events member_gallery_upload_attempts
member_onboarding member_planner_drafts member_qr_identities merch_addresses merch_audit merch_orders merch_outbox
points_ledger preliminary_reservations private_poll_invitations private_polls public_planner_handoffs
reservation_accommodation reservation_member_comments reservation_requests reservations reward_redemptions
transactional_email_audit transactional_email_events united_history_claims united_history_evidence united_points_ledger'''.split())


def verify(db):
    if db.execute('pragma integrity_check').fetchall() != [('ok',)] or db.execute('pragma foreign_key_check').fetchall():
        raise ValueError('Invalid restored database')


def records(db, table):
    return db.execute('select * from ' + table + ' order by rowid').fetchall()


def rehearse(path, email, journey=False):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_HASH:
        raise ValueError('This rehearsal describes only the reviewed October export')
    source, clean = sqlite3.connect(':memory:'), sqlite3.connect(':memory:')
    source.executescript(raw.decode('utf-8-sig'))
    verify(source)
    tables = {r[0] for r in source.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'")}
    assert tables == KEEP | CLEAR | {'members'}
    assert not records(source, 'mailing_contacts') and not records(source, 'event_payments') and not records(source, 'merch_orders')
    owners = source.execute("select id,email_verified from members where lower(email)=lower(?) and role='admin' and status='active'", (email,)).fetchall()
    if len(owners) != 1:
        raise ValueError('Owner mismatch')
    owner_id, verified = owners[0]
    for sql, in source.execute("select sql from sqlite_master where type='table' and name not like 'sqlite_%' order by rowid"):
        clean.execute(sql)
    for table in sorted(KEEP | {'members'}):
        rows = records(source, table) if table != 'members' else source.execute('select * from members where id=?', (owner_id,)).fetchall()
        if rows:
            clean.executemany('insert into ' + table + ' values (' + ','.join('?' * len(rows[0])) + ')', rows)
    clean.execute('update members set history_completed_at=null,last_login_at=null')
    for sql, in source.execute("select sql from sqlite_master where type in ('index','view','trigger') and sql is not null order by rowid"):
        clean.execute(sql)
    clean.commit()
    clean.execute('pragma foreign_keys=on')
    verify(clean)
    for table in KEEP:
        assert records(clean, table) == records(source, table)
    assert all(not records(clean, table) for table in CLEAR)
    assert clean.execute('select id,email_verified,role from members').fetchall() == [(owner_id, verified, 'admin')]
    print('Database restore and isolated rebuild OK. Owner D1 email_verified:', verified)
    for table in ['members','cars','car_photos','gallery_submissions','united_history_evidence','reservations','preliminary_reservations','united_points_ledger','events','event_accommodation_photos','merch_products','merch_media']:
        print(table, len(records(source, table)), '->', len(records(clean, table)))
    print('Public member submissions requiring classification before any reset:',
          source.execute("select count(*) from gallery_submissions where status='approved'").fetchone()[0])
    root = pathlib.Path(__file__).resolve().parents[1]
    for filename in ['migrations/2026-12-03-event-tariffs.sql','migrations/2026-12-03-event-services.sql','migrations/2026-12-11-purchase-snapshot.sql','migrations/2026-12-11-operation-settings.sql','operations/united-2027-tariffs.sql','operations/united-2027-publish-closed.sql']:
        clean.executescript((root / 'db' / filename).read_text(encoding='utf-8'))
    verify(clean)
    assert clean.execute('select id,registration_status,live_enabled from events where is_current=1').fetchall() == [('united-2027','closed',0)]
    if journey:
        import base64
        import io
        import json
        import subprocess
        import zxingcpp
        from PIL import Image
        run = subprocess.run(['node', 'scripts/rehearse-2027-journey.mjs'], cwd=root,
                             input='\n'.join(clean.iterdump()), encoding='utf-8', stdout=subprocess.PIPE, check=True)
        qr = json.loads(run.stdout)
        decoded = zxingcpp.read_barcode(Image.open(io.BytesIO(base64.b64decode(qr['png']))))
        assert decoded and decoded.valid
        fields = dict(f.split(':', 1) for f in decoded.text.split('*')[2:])
        assert (fields['ACC'], fields['CC'], fields['AM'], fields['X-VS']) == ('CZ0220100000003636363601','CZK','284.00',qr['vs'])
        print('Local Auth verification and password sign-in, member workflow, kitchen, captured email and decoded QR: OK')
    clean.close()
    source.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('export', type=pathlib.Path)
    parser.add_argument('--owner-email', required=True)
    parser.add_argument('--journey', action='store_true', help='Exercise local Auth emulator and decode the payment QR with zxing-cpp and Pillow')
    args = parser.parse_args()
    rehearse(args.export, args.owner_email, args.journey)
