/** A section of the (fake) report: just row counts, so no user data is involved. */
type Section = { rows: number[] };

const sections: Record<string, Section> = {
  users: { rows: [3, 5, 8] },
};

/**
 * Builds a small summary report. Intentional failure scenario 2: there is no
 * "orders" section, so `orders.rows` reads a property of `undefined` and throws a
 * real `TypeError`. Nothing catches it, so the request fails with a 500 and the
 * http span's source points at the line below, taken from the error's stack.
 */
export function generateReport(): { users: number; orders: number } {
  const orders = sections["orders"];
  return { users: sections.users.rows.length, orders: orders.rows.length };
}
