.PHONY: test seatline burstsort

test:
	cd projects/seatline && python3 -m unittest -v
	cd projects/burstsort && python3 -m unittest -v
	node --test projects/burstsort/analysis.test.mjs
	node --check projects/seatline/web/app.js
	for file in projects/burstsort/*.mjs; do node --check "$$file" || exit 1; done

seatline:
	cd projects/seatline && python3 server.py --demo

burstsort:
	cd projects/burstsort && python3 -m http.server 8091 --bind 127.0.0.1
