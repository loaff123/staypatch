"""Independent checks for valid StayPatch inputs. Run with assertions enabled."""
from copy import deepcopy
from itertools import product
from math import prod
from pathlib import Path
from random import Random
import json
import subprocess

SEED = 20261229


def audit(result):
    """Replay every returned witness. No claim about nulls or optimality here."""
    if not __debug__:
        raise RuntimeError("Enable assertions")
    assert set(result) == {'job', 'options'}
    job, options = result['job'], result['options']
    a, b, allowed = job['request']
    stays = job['stays']
    assert type(options) is list and len(options) == b - a
    for k, option in enumerate(options):
        if option is None:
            continue
        assert set(option) == {'first', 'last', 'cost', 'changes', 'count',
                               'assignment', 'must', 'may'}
        first, last = option['first'], option['last']
        assert type(first) is int and type(last) is int
        assert first in allowed and last in allowed
        assert (first == last) == (k == 0)
        taken = {(night, first if night < a + k else last) for night in range(a, b)}
        assigned = option['assignment']
        assert type(assigned) is list and len(assigned) == len(stays)
        changed, cost = set(), 0
        for i, (room, stay) in enumerate(zip(assigned, stays, strict=True)):
            _, start, end, home, weight, rooms = stay
            assert type(room) is int and room in rooms
            for night in range(start, end):
                assert (night, room) not in taken
                taken.add((night, room))
            if room != home:
                changed.add(i)
                cost += weight
        assert type(option['changes']) is int and option['changes'] == len(changed)
        assert type(option['cost']) is int and option['cost'] == cost
        for key in ('must', 'may'):
            ids = option[key]
            assert type(ids) is list
            assert all(type(i) is int and 0 <= i < len(stays) for i in ids)
            assert ids == sorted(set(ids))
            assert all(len(stays[i][-1]) > 1 for i in ids)
        assert set(option['must']) <= changed <= set(option['may'])
        count = option['count']
        assert type(count) is str and count.isascii() and count.isdigit() and count[0] != '0'
        if count == '1':
            assert option['must'] == option['may']
    return True


def _enumerate(job):
    """Enumerate complete room vectors, then test all eligible request paths."""
    a, b, rooms = job['request']
    stays = job['stays']
    paths = len(rooms) * (1 + (len(rooms) - 1) * (b - a - 1))
    if paths * prod(len(row[-1]) for row in stays) > 8_000_000:
        raise ValueError('Use audit() for large jobs')

    def mask(start, end):
        return (1 << end) - (1 << start)

    spans = [mask(row[1], row[2]) for row in stays]
    candidates = [(k, x, y, mask(a, a+k), mask(a+k, b))
                  for k in range(b-a) for x in rooms for y in rooms
                  if (x == y) == (k == 0)]
    best = [None] * (b-a)
    for vector in product(*(row[-1] for row in stays)):
        used = [0] * (job['rooms'] + 1)
        for room, span in zip(vector, spans, strict=True):
            if used[room] & span:
                break
            used[room] |= span
        else:
            moved = {i for i, r in enumerate(vector) if r != stays[i][3]}
            key = sum(stays[i][4] for i in moved), len(moved)
            for k, x, y, before, after in candidates:
                if used[x] & before or used[y] & after:
                    continue
                old = best[k]
                if old is None or key < old[0]:
                    best[k] = key, 1, moved, moved
                elif key == old[0]:
                    best[k] = key, old[1]+1, old[2] & moved, old[3] | moved
    return best


def check(result):
    """Check small jobs by exhaustive comparison. Any optimal witness is valid."""
    audit(result)
    for option, expected in zip(result['options'], _enumerate(result['job']), strict=True):
        if expected is None:
            assert option is None
        else:
            assert option is not None
            key, count, must, may = expected
            assert (option['cost'], option['changes']) == key
            assert option['count'] == str(count)
            assert option['must'] == sorted(must) and option['may'] == sorted(may)
    return True


def _cases():
    # A or B must vacate. Both need C to move as well.
    yield dict(rooms=4, nights=3, request=[1, 4, [1, 2]], stays=[
        ['A', 1, 4, 1, 2, [1, 3]], ['B', 1, 4, 2, 2, [2, 3]],
        ['C', 1, 4, 3, 3, [3, 4]]])
    # Only a switch at the shared checkout and arrival can work.
    yield dict(rooms=2, nights=4, request=[1, 5, [1, 2]], stays=[
        ['Lock1', 1, 3, 1, 1, [1]], ['Lock2', 3, 5, 2, 1, [2]]])
    # One change and two changes cost the same.
    yield dict(rooms=4, nights=1, request=[1, 2, [1, 2]], stays=[
        ['A', 1, 2, 1, 2, [1, 4]], ['B', 1, 2, 2, 1, [2, 3]],
        ['C', 1, 2, 3, 1, [3, 4]]])
    yield dict(rooms=6, nights=42, request=[1, 43, list(range(1, 7))], stays=[])
    yield dict(rooms=2, nights=42, request=[41, 43, [2]], stays=[
        ['Long', 1, 43, 2, 999, [1, 2]], ['Early', 1, 2, 1, 999, [1]]])
    yield dict(rooms=3, nights=7, request=[3, 7, [1, 2]], stays=[
        ['Overlap', 1, 8, 1, 2, [1, 3]], ['Other', 4, 8, 2, 4, [2, 3]]])
    rng = Random(SEED)
    for i in range(600):
        n = 2 + i % 3
        nights = rng.randint(1, 7)
        rooms = list(range(1, n+1))

        def dates():
            return sorted(rng.sample(range(1, nights+2), 2))

        def allowed(home):
            return sorted({home} | {r for r in rooms if rng.random() < 0.5})

        stays = []
        for _ in range(rng.randint(1, 12)):
            home = rng.choice(rooms)
            a, b = dates()
            if any(h == home and x < b and a < y for _, x, y, h, *_ in stays):
                continue
            w = rng.choice([1, 1, 2, 3, 999])
            stays.append(['S'+str(len(stays)), a, b, home, w, allowed(home)])
            if len(stays) == 6:
                break
        rng.shuffle(stays)
        yield dict(rooms=n, nights=nights, stays=stays,
                   request=[*dates(), allowed(rng.choice(rooms))])


def _corrupt(answers):
    first = answers[0]['options'][0]
    assert first['count'] == '2' and first['must'] == [2] and first['may'] == [0, 1, 2]
    assert answers[2]['options'][0]['changes'] == 1
    bad = []
    for key, value in [
            ('count', '3'), ('count', 2), ('cost', 6), ('changes', 1),
            ('must', []), ('may', [2]), ('assignment', [3, 3, 4]),
            ('assignment', [1, 2, 3]), ('first', 4), ('extra', 0)]:
        r = deepcopy(answers[0])
        r['options'][0][key] = value
        bad.append(r)
    for index, value in [(0, None), (1, first)]:
        r = deepcopy(answers[0])
        r['options'][index] = value
        bad.append(r)
    r = deepcopy(answers[1])
    r['options'][1], r['options'][2] = r['options'][2], None
    bad.append(r)
    # Valid witness at minimum weight, but not minimum change count.
    r = deepcopy(answers[2])
    r['options'][0].update(first=2, last=2, assignment=[1, 3, 4],
                           changes=2, must=[1, 2], may=[1, 2])
    assert audit(r)
    bad.append(r)
    for case in bad:
        try:
            check(case)
        except AssertionError:
            continue
        raise AssertionError('Damaged output went undetected')
    return len(bad)


def main():
    jobs = list(_cases())
    program = """
      import {readFileSync} from 'node:fs'
      import {solve} from './core.mjs'
      const jobs=JSON.parse(readFileSync(0,'utf8'))
      console.log(JSON.stringify(jobs.map(job=>solve(job))))
    """
    answers = json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', program], input=json.dumps(jobs),
        cwd=Path(__file__).resolve().parent, text=True))
    total = feasible = tied = varying = none = 0
    for job, result in zip(jobs, answers, strict=True):
        assert result['job'] == job
        check(result)
        none += not any(result['options'])
        for o in result['options']:
            total += 1
            if o is not None:
                feasible += 1
                tied += o['count'] != '1'
                varying += o['must'] != o['may']
    caught = _corrupt(answers)
    print(f'PASS seed {SEED}, {len(jobs)} jobs, {none} no fit, {total} options, '
          f'{feasible} feasible, {tied} ties, {varying} varying change sets, '
          f'{caught} corruptions caught')


if __name__ == '__main__':
    main()
