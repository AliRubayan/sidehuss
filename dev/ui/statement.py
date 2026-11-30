# Writes dev/ui/statement.pdf: a one-page bank statement of four lines, as small as a valid PDF gets (804 bytes).
# The simulator walk hands it to the app's own reader (dev/ui/sim.cjs, at its end), and the touch tests put it in
# the simulator's Files. Its lines are the ones dev/ui/scope.cjs prints to a PDF with the browser.
#   python3 dev/ui/statement.py
import os
lines = ['Statement of Account - Saudi National Bank',
         '2026-11-20 Ref 100000001 POS STARBUCKS RIYADH -18.00 SAR',
         '2026-11-21 Ref 100000002 POS KUDU -35.50 SAR',
         '2026-11-25 Ref 100000003 Salary ABC Co +9,000.00 SAR']
esc = lambda t: t.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
stream = 'BT /F1 11 Tf 50 780 Td ' + ' 0 -24 Td '.join('(%s) Tj' % esc(l) for l in lines) + ' ET'
objs = ['<</Type/Catalog/Pages 2 0 R>>',
        '<</Type/Pages/Kids[3 0 R]/Count 1>>',
        '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
        '<</Length %d>>\nstream\n%s\nendstream' % (len(stream), stream),
        '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>']
out, offs = b'%PDF-1.4\n', []
for i, o in enumerate(objs, 1):
    offs.append(len(out)); out += ('%d 0 obj\n%s\nendobj\n' % (i, o)).encode('latin-1')
xref = len(out)
out += ('xref\n0 %d\n' % (len(objs) + 1)).encode() + b'0000000000 65535 f \n' + b''.join(('%010d 00000 n \n' % o).encode() for o in offs)
out += ('trailer\n<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, xref)).encode()
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'statement.pdf'), 'wb').write(out)
print(len(out), 'bytes')
