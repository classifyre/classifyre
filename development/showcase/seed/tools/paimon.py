"""Writes the Paimon table once, on your machine: the CLI image has no pypaimon.

    cd development/showcase && PYTHONPATH=seed uv run -q --python 3.11 --with pypaimon python seed/tools/paimon.py
"""

import random
import shutil
from pathlib import Path

import pyarrow as pa
from common import People, email
from pypaimon import CatalogFactory, Schema

HERE = Path(__file__).resolve().parents[1] / "fixtures"
shutil.rmtree(HERE / "paimon", ignore_errors=True)
rng, people = random.Random(910), People(910)
rows = []
for n in range(40):
    first, last = people.next("AT")
    rows.append({"customer_id": 1001 + n, "contact_email": email(first, last), "topic": rng.choice(["repair", "fitting", "return"]),
                 "store": rng.choice(["Wien", "München", "Leeds"])})
content = pa.Table.from_pylist(rows)
catalog = CatalogFactory.create({"warehouse": str(HERE / "paimon")})
catalog.create_database("service", True)
catalog.create_table("service.appointments", Schema.from_pyarrow_schema(content.schema), True)
builder = catalog.get_table("service.appointments").new_batch_write_builder()
write, commit = builder.new_write(), builder.new_commit()
write.write_arrow(content)
commit.commit(write.prepare_commit())
write.close()
commit.close()
print(len(rows), "rows in", HERE / "paimon")
