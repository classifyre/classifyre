import { ExportQueryService } from './export-query.service';

describe('the rows of a CSV', () => {
  const service = new ExportQueryService();
  const flat = (sql: string) => sql.replace(/\s+/g, ' ');

  it('are those the page of a Spark source lists: of the workflows on it', () => {
    const findings = service.buildFindingsQuery({
      sourceId: ['spark-1', 'spark-2'],
    });
    expect(flat(findings.sql)).toContain(
      '(f.source_id IN ($1, $2) OR f.source_id IN (SELECT source_id FROM workflows WHERE engine_source_id IN ($1, $2)))',
    );
    const assets = service.buildAssetsQuery({
      asset_sourceId: 'spark-1',
    });
    expect(flat(assets.sql)).toMatch(
      /\(a\.source_id IN \((\$\d+)\) OR a\.source_id IN \(SELECT source_id FROM workflows WHERE engine_source_id IN \(\1\)\)\)/,
    );
    expect(assets.params).toContain('spark-1');
  });
});
