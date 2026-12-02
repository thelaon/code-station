"""Compare the independently authored file fixtures with a supplied CPython."""
import argparse
import base64
import hashlib
import json
import re
from pathlib import Path
import subprocess
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--python', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--suite', type=Path, help='Optional independently authored file fixture module')
    parser.add_argument('--windows-roots-reference', action='store_true',
                        help='Replace C: in fixture source with a temporary root; checks file logic, not the browser alias adapter')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    fixture = args.suite.resolve() if args.suite else root / 'tests/python/file-cases.cjs'
    raw = subprocess.check_output(
        ['node', '-e', 'process.stdout.write(JSON.stringify(require(process.argv[1]).cases))', str(fixture)],
        cwd=root,
    )
    rows = []
    for case in json.loads(raw):
        if case.get('browserOnly'):
            continue
        with tempfile.TemporaryDirectory() as directory:
            for item in case.get('inputFiles') or []:
                target = Path(directory) / item['name']
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(base64.b64decode(item['data']))
            if case.get('fileProtocol', 1) >= 2:
                for item in case.get('outputFiles') or []:
                    (Path(directory) / item['name']).parent.mkdir(parents=True, exist_ok=True)
            code = case['code']
            if args.windows_roots_reference:
                for name in ('素材', 'KS'):
                    (Path(directory) / name).mkdir(exist_ok=True)
                code = re.sub(r'(?i)c:(?=[\\/])', lambda _: Path(directory).as_posix(), code)
            result = subprocess.run(
                [str(args.python.resolve()), '-X', 'utf8', '-c', code],
                cwd=directory, input=case['stdin'].encode('utf-8'), capture_output=True, timeout=8,
            )
            stdout = result.stdout.decode('utf-8')
            passed = result.returncode == case['exitCode'] and stdout.replace('\r\n', '\n') == case['stdout']
            remaining, files, file_matches = 65536, [], True
            for index, item in enumerate(case.get('outputFiles') or []):
                target = Path(directory) / item['name']
                state = 'missing' if not target.is_file() else 'too_large' if target.stat().st_size > remaining else 'present'
                match = False
                if state == 'present':
                    data = target.read_bytes()
                    remaining -= len(data)
                    match = base64.b64encode(data).decode('ascii') == item['data']
                file_matches = file_matches and match
                if case.get('states'):
                    passed = passed and state == case['states'][index]
                files.append({'name': item['name'], 'state': state, 'matchesExpected': match})
            stdout_matches = True
            if case.get('checkStdout'):
                candidates = [case.get('expectedStdout', case['stdout'])] + case.get('stdoutAlternatives', [])
                clean = lambda value: value.replace('\r\n', '\n').removesuffix('\n')
                stdout_matches = any(clean(stdout) == clean(value) for value in candidates)
            grading_matches = file_matches and stdout_matches
            if case['kind'] == 'pass':
                passed = passed and grading_matches
            elif case['kind'] == 'wrong_output':
                passed = passed and not grading_matches
            rows.append({'id': case['id'], 'passed': passed, 'exitCode': result.returncode,
                         'stdoutRaw': stdout, 'stderr': result.stderr.decode('utf-8'), 'files': files})
    version = subprocess.check_output([str(args.python.resolve()), '--version']).decode().strip()
    report = {'python': str(args.python.resolve()), 'version': version,
              'suiteSha256': hashlib.sha256(fixture.read_bytes()).hexdigest(),
              'windowsRootsReference': args.windows_roots_reference,
              'stdoutComparison': 'CRLF normalized to LF; file bytes remain exact. Explicit UTF-8 Python mode.',
              'ok': all(row['passed'] for row in rows), 'cases': rows}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'ok': report['ok'], 'cases': len(rows), 'version': version}))
    if not report['ok']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
