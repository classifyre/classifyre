"""Metrics of a Data Product: from a question to SQL (docs/prd/semantic_layer/02).

:mod:`.guard` decides whether the reader's masks leave the number right,
:mod:`.compile` turns the question into SQL with Apache Ossie's compiler
(``_ossie``, copied), and the query gate then treats that SQL like any other.
"""
