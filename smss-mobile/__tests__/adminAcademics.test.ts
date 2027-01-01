import { markList, periodProblem, testProblem } from '../src/features/admin/academics/rules';

const row = (marks: string, absent = false) => ({ studentId: 's', name: 'n', roll: '', marks, absent });

it('wants a mark within the maximum, or absent, for every student', () => {
  expect(testProblem('Quiz', '20', [row('18.5'), row('', true)])).toBeNull();
  expect(testProblem('Quiz', '20', [row('21'), row('')])).toMatch('2 student(s)');
  expect(testProblem('', '20', [row('1')])).toMatch('title');
  expect(testProblem('Quiz', '0', [row('0')])).toMatch('Maximum');
  expect(markList([row('', true)])).toEqual([{ studentId: 's', isAbsent: true, obtainedMarks: null }]);
});

it('checks a period or break', () => {
  expect(periodProblem(false, '1', '', '09:00', '09:45')).toBeNull();
  expect(periodProblem(true, '', ' ', '09:00', '09:45')).toMatch('break');
  expect(periodProblem(false, '1', '', '10:00', '09:45')).toMatch('after');
});
