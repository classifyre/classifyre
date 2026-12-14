When the database restarts during an installation or upgrade, the API, the worker and the SQL connections now wait about a minute for it and then start, instead of failing or staying stuck.
