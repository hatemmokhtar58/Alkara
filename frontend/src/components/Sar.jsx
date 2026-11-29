/** An amount with the Saudi Riyal symbol. The symbol is drawn by CSS (.sar::after),
 *  so the text itself stays a plain number for copying and for the tests. */
export default function Sar({ value }) {
    return <span className="sar">{Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>;
}
