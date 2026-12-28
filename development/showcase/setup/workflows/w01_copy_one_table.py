# %% [markdown]
# # Copy one table
#
# The smallest workflow there is: read a table, write a table. Everything around it already works: it runs with its
# owner's rights, the masks of the table apply, and the result is checked for personal data before anyone can read it.

# %% [code] copy
centers = ctx.read("cost_centers")
ctx.log(f"{centers.num_rows} cost centers, columns: {', '.join(centers.column_names)}")

ctx.write("cost_centers", centers)
