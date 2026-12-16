"""Read-only report aggregation, live provenance gates and shell preflight."""
import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from collections import Counter
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

BACKEND=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BACKEND))
from main import app
from engines import benchmark_summary as summary


@pytest.fixture
def reports(tmp_path,monkeypatch):
    for name in ('load_test_report.json','eval_harness_offline_report.json','final-tests.log'):
        shutil.copy2(summary.RESULTS/name,tmp_path/name)
    monkeypatch.setattr(summary,'RESULTS',tmp_path)
    return tmp_path


def test_real_aggregation_has_exact_evidence_and_six_samples(reports):
    response=TestClient(app).get('/api/system/benchmarks')
    assert response.status_code==200
    data=response.json()
    assert data['live_available'] is False and data['live'] is None
    assert [r['qps'] for r in data['load']['levels']]==[100.335,88.952,73.892]
    assert [r['http_200'] for r in data['load']['levels']]==[600]*3
    assert all(r['locked_errors']==r['http_5xx']==0 for r in data['load']['levels'])
    assert data['sample_count']==74 and data['dataset_counts']=={'math':30,'grading':24,'pedagogy':20}
    assert Counter(s['user_group'] for s in data['samples'])=={'normal_student':2,'college_learner':2,'teacher_student_collab':2}
    assert len(data['samples'])==6
    assert data['offline']['zero_pending']==2
    assert data['offline']['pool_50_seconds']==.038
    assert data['offline']['golden_passed']==30 and data['load']['llm_peak']==12
    assert 'provider_identity' not in response.text and 'http://' not in response.text


@pytest.mark.parametrize('artifact',['mock','malformed','invalid_records','wrong_mode'])
def test_mock_or_incomplete_file_is_never_live(reports,artifact):
    path=reports/'eval_harness_live_report.json'
    report=json.loads((reports/'eval_harness_offline_report.json').read_text())
    if artifact=='malformed':path.write_text('{')
    else:
        if artifact=='invalid_records':report['records']=['invalid']
        if artifact=='wrong_mode':report['mode']='live';report['mock_pipeline_drill']=False
        path.write_text(json.dumps(report))
    response=TestClient(app).get('/api/system/benchmarks')
    assert response.status_code==200
    assert response.json()['live_available'] is False


def test_valid_live_format_switch_and_secret_safe_whitelist(reports,monkeypatch):
    # This is a unit fixture for the branch, not a real online score artifact.
    secret='unit-eval-sensitive-secret'
    monkeypatch.setenv('EVAL_GENERAL_API_KEY',secret)
    report=json.loads((reports/'eval_harness_offline_report.json').read_text())
    report.update(mode='live',mock_pipeline_drill=False)
    report['scope']['real_online_scores']=True
    report['provider_identity']={'baseline_general':{'api_key':secret,'base_url':'https://user:password@example.test/?api_key='+secret}}
    for row in report['records']:
        row.update(mode='live',mock_pipeline_drill=False)
        row['initial_response']={'api_key':secret,'text':'https://user:password@example.test/'}
    (reports/'eval_harness_live_report.json').write_text(json.dumps(report))
    response=TestClient(app).get('/api/system/benchmarks')
    data=response.json()
    assert response.status_code==200 and data['live_available'] is True and data['live']['kind']=='live'
    assert len(data['live']['systems'])==3
    assert secret not in response.text and 'password' not in response.text and 'example.test' not in response.text
    assert 'initial_response' not in response.text and 'provider_identity' not in response.text


def test_missing_or_damaged_reports_do_not_invent_numbers(reports):
    (reports/'load_test_report.json').write_text('bad JSON')
    response=TestClient(app).get('/api/system/benchmarks')
    assert response.status_code==503


def test_preview_secret_and_url_redaction(monkeypatch):
    monkeypatch.setenv('EVAL_OMNIEDU_API_KEY','sample-sensitive-secret')
    result=summary._safe({'question':'sample-sensitive-secret https://u:p@example.test/?token=x','api_key':'do not emit'})
    assert 'sample-sensitive-secret' not in str(result) and 'example.test' not in str(result) and 'api_key' not in result


def test_live_script_checks_environment_without_calling_provider(monkeypatch):
    env={k:v for k,v in os.environ.items() if not k.startswith(('EVAL_GENERAL_','EVAL_OMNIEDU_'))}
    env['EVAL_GENERAL_API_KEY']='unit-secret-not-to-be-printed'
    result=subprocess.run(['bash',str(BACKEND/'benchmarks/run_live_eval.sh')],env=env,capture_output=True,text=True)
    assert result.returncode==2
    assert 'EVAL_GENERAL_BASE_URL' in result.stderr and 'unit-secret-not-to-be-printed' not in result.stderr


def test_live_script_sequences_smoke_then_full_and_stops_on_failure(tmp_path):
    # A fake Python executable records only CLI flags; no network or live scores.
    runner=tmp_path/'python-fixture'
    log=tmp_path/'calls'
    runner.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$BENCH_SCRIPT_TEST_LOG"\nexit "${BENCH_SCRIPT_TEST_EXIT:-0}"\n')
    runner.chmod(0o700)
    env={**os.environ,'EDUFORGE_EVAL_PYTHON':str(runner),'BENCH_SCRIPT_TEST_LOG':str(log)}
    for prefix in ('EVAL_GENERAL','EVAL_OMNIEDU'):
        for suffix in ('BASE_URL','API_KEY','MODEL'):env[prefix+'_'+suffix]='unit-only-value'
    run=lambda:subprocess.run(['bash',str(BACKEND/'benchmarks/run_live_eval.sh')],env=env,capture_output=True,text=True)
    assert run().returncode==0
    lines=log.read_text().splitlines()
    assert len(lines)==2 and '--limit 2 --concurrency 2 --resume' in lines[0] and '--mode live --concurrency 4 --resume' in lines[1]
    log.unlink();env['BENCH_SCRIPT_TEST_EXIT']='1'
    assert run().returncode==1 and len(log.read_text().splitlines())==1


def test_static_snapshot_matches_data_after_file_timestamp_changes(reports):
    text=(BACKEND.parent/'frontend/src/data/benchmarkSnapshot.ts').read_text()
    literal=text.split('const snapshotData = ',1)[1].split(';\nexport type',1)[0]
    snapshot=json.loads(literal)
    # A checkout or archive extraction can change mtimes without changing data.
    for name in ('load_test_report.json','eval_harness_offline_report.json','final-tests.log'):
        os.utime(reports/name,(1700000000,1700000000))
    actual=summary.aggregate_benchmarks()
    actual.update(live_available=False,live=None,live_state='静态快照未包含在线模型成绩')
    actual['sources']=[s for s in actual['sources'] if 'live_report' not in s['file']]
    assert snapshot['sources'][0]['date'] != actual['sources'][0]['date']
    for value in (snapshot,actual):
        for source in value['sources']:
            assert len(source.pop('date'))==10
    assert snapshot==actual
