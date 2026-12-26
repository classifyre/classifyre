import { ExportQueryService } from './export-query.service';

describe('the rows of a CSV', () => {
  const service = new ExportQueryService();
  const flat = (sql: string) => sql.replace(/\s+/g, ' ');

  it('are those the page of a Spark source lists: of the workflows on it', () => {
    const findings = service.buildFindingsQuery({
      sourceId: ['spark-1', 'spark-2'],
    });
    expect(flat(findings.sql)).toContain(
      '(f.source_id IN ($1, $2) OR f.source_id IN (SELECT w.source_id FROM workflows w JOIN workflow_runs r ON r.id = w.published_run_id JOIN storage_places p ON p.id = r.storage_place_id WHERE p.source_id IN ($1, $2)))',
    );
    const assets = service.buildAssetsQuery({
      asset_sourceId: 'spark-1',
    });
    expect(flat(assets.sql)).toMatch(
      /\(a\.source_id IN \((\$\d+)\) OR a\.source_id IN \(.*WHERE p\.source_id IN \(\1\)\)\)/,
    );
    expect(assets.params).toContain('spark-1');
  });
});
