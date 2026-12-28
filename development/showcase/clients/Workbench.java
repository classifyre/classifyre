import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;

/** What SQL Workbench/J, DBeaver or DataGrip do over JDBC: list, describe, page through rows, ask with a parameter. */
public class Workbench {
    static int failed = 0;

    static void report(String what, boolean good, Object detail) {
        if (!good) failed++;
        System.out.println((good ? "PASS " : "FAIL ") + what + ": " + detail);
    }

    public static void main(String[] a) throws Exception {
        Properties login = new Properties();
        login.put("user", System.getenv("PGUSER"));
        login.put("password", System.getenv("PGPASSWORD"));
        login.put("sslmode", "verify-ca");
        login.put("sslrootcert", "/ca.crt");
        try (Connection c = DriverManager.getConnection(a[0], login)) {
            report("signs in", c.isValid(20), c.getMetaData().getDatabaseProductName() + " " + c.getMetaData().getDatabaseProductVersion());
            List<String> tables = new ArrayList<>();
            try (ResultSet r = c.getMetaData().getTables(null, "products%", "%", null)) {
                while (r.next()) tables.add(r.getString("TABLE_SCHEM") + "." + r.getString("TABLE_NAME"));
            }
            report("object tree lists the products", tables.size() >= 7, tables.size() + " tables, such as " + tables.get(0));
            int columns = 0;
            try (ResultSet r = c.getMetaData().getColumns(null, "products.metrics_03_star_model_retail", "sales", "%")) {
                while (r.next()) columns++;
            }
            report("columns of the sales table", columns == 10, columns);
            c.setAutoCommit(false);
            try (PreparedStatement s = c.prepareStatement(
                    "SELECT * FROM products.metrics_03_star_model_retail.sales WHERE order_date >= DATE '2026-09-01'")) {
                s.setFetchSize(500);
                int rows = 0;
                try (ResultSet r = s.executeQuery()) {
                    while (r.next()) rows++;
                }
                report("pages through a quarter of sales", rows > 3000, rows + " rows");
            }
            c.commit();
            // Ana may not take data out, so 10,000 rows is the most one query gives her.
            try (PreparedStatement s = c.prepareStatement("SELECT * FROM products.metrics_03_star_model_retail.sales")) {
                s.setFetchSize(500);
                try (ResultSet r = s.executeQuery()) {
                    while (r.next()) { }
                    report("stops a copy of the whole table", false, "it was given out");
                }
            } catch (SQLException stopped) {
                report("stops a copy of the whole table", true, stopped.getMessage().split("\n")[0]);
            }
            c.rollback();
            try (PreparedStatement s = c.prepareStatement("SELECT product_name, orders FROM "
                    + "(SELECT a.product_name, count(DISTINCT s.order_id) AS orders FROM products.metrics_03_star_model_retail.sales s "
                    + "JOIN products.metrics_03_star_model_retail.articles a ON a.sku = s.sku WHERE a.category = ? GROUP BY 1) t "
                    + "ORDER BY orders DESC LIMIT 3")) {
                s.setString(1, "Footwear");
                List<String> best = new ArrayList<>();
                try (ResultSet r = s.executeQuery()) {
                    while (r.next()) best.add(r.getString(1) + " " + r.getInt(2));
                }
                report("join of two tables with a parameter", !best.isEmpty(), best);
            }
            c.commit();
            for (String closed : new String[] {"\"finance.ledger\".invoices", "products.sql_18_product_on_products_cockpit.budget"}) {
                try (PreparedStatement s = c.prepareStatement("SELECT * FROM " + closed); ResultSet r = s.executeQuery()) {
                    report("refuses " + closed, false, "it was readable");
                } catch (SQLException refused) {
                    report("refuses " + closed, true, refused.getMessage().split("\n")[0]);
                }
                c.rollback();
            }
        }
        System.exit(failed == 0 ? 0 : 1);
    }
}
