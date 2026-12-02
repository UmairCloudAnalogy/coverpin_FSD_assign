import { DependencyGraph } from './dependency-graph';
import {
  DependencyCycleError,
  MissingPrerequisiteError,
  RuleConfigurationError,
} from '../../common/errors/domain.error';

const n = (code: string, ...prerequisites: string[]) => ({ code, prerequisites });

describe('DependencyGraph', () => {
  it('orders a single prerequisite before its dependent', () => {
    const g = DependencyGraph.validated([n('FIRE', 'BUILDING'), n('BUILDING')]);
    expect(g.topologicalOrder()).toEqual(['BUILDING', 'FIRE']);
  });

  it('supports multiple prerequisites', () => {
    const g = DependencyGraph.validated([n('TRADE', 'BUILDING', 'SHOP'), n('BUILDING'), n('SHOP')]);
    const order = g.topologicalOrder();
    expect(order.indexOf('TRADE')).toBeGreaterThan(order.indexOf('BUILDING'));
    expect(order.indexOf('TRADE')).toBeGreaterThan(order.indexOf('SHOP'));
    expect(g.prerequisitesOf('TRADE')).toEqual(['BUILDING', 'SHOP']);
  });

  it('keeps independent permits in input order and in the same parallel level', () => {
    const g = DependencyGraph.validated([n('GST'), n('SHOP'), n('FSSAI')]);
    expect(g.topologicalOrder()).toEqual(['GST', 'SHOP', 'FSSAI']);
    expect(g.parallelLevels()).toEqual([['GST', 'SHOP', 'FSSAI']]);
  });

  it('resolves nested (multi-level) dependencies and transitive dependents', () => {
    const g = DependencyGraph.validated([
      n('LIQUOR', 'FIRE', 'TRADE'),
      n('FIRE', 'BUILDING'),
      n('TRADE', 'BUILDING', 'SHOP'),
      n('BUILDING'),
      n('SHOP'),
    ]);
    expect(g.topologicalOrder()).toEqual(['BUILDING', 'SHOP', 'FIRE', 'TRADE', 'LIQUOR']);
    expect(g.parallelLevels()).toEqual([['BUILDING', 'SHOP'], ['FIRE', 'TRADE'], ['LIQUOR']]);
    expect(g.transitiveDependentsOf('BUILDING')).toEqual(['LIQUOR', 'FIRE', 'TRADE']);
    expect(g.dependentsOf('SHOP')).toEqual(['TRADE']);
  });

  it('detects circular dependencies and reports the cycle path', () => {
    const g = new DependencyGraph([n('A', 'B'), n('B', 'C'), n('C', 'A'), n('D')]);
    expect(g.findCycle()).toEqual(['A', 'B', 'C', 'A']);
    expect(() => g.validate()).toThrow(DependencyCycleError);
    expect(() => g.topologicalOrder()).toThrow(
      'Circular permit dependency detected: A -> B -> C -> A',
    );
  });

  it('detects self-dependencies', () => {
    expect(new DependencyGraph([n('A', 'A')]).findCycle()).toEqual(['A', 'A']);
  });

  it('detects cycles that are not reachable from the first node', () => {
    const g = new DependencyGraph([n('ROOT'), n('X', 'Y'), n('Y', 'X')]);
    expect(g.findCycle()).toEqual(['X', 'Y', 'X']);
  });

  it('detects missing prerequisites', () => {
    const g = new DependencyGraph([n('FIRE', 'BUILDING'), n('LIQUOR', 'FIRE', 'EXCISE_REG')]);
    expect(g.findMissingPrerequisites()).toEqual([
      { permit: 'FIRE', prerequisite: 'BUILDING' },
      { permit: 'LIQUOR', prerequisite: 'EXCISE_REG' },
    ]);
    try {
      g.validate();
      fail('expected error');
    } catch (e) {
      expect(e).toBeInstanceOf(MissingPrerequisiteError);
      expect((e as Error).message).toContain('FIRE requires BUILDING');
    }
  });

  it('rejects duplicate permit codes', () => {
    expect(() => new DependencyGraph([n('A'), n('A')])).toThrow(RuleConfigurationError);
  });

  it('handles an empty graph', () => {
    const g = DependencyGraph.validated([]);
    expect(g.topologicalOrder()).toEqual([]);
    expect(g.parallelLevels()).toEqual([]);
  });
});
