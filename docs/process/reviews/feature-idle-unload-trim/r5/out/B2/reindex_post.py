import urllib.request, json, sys
ids=['8nOPF_KylNQQ', 'c9OfIXdpAxy5', 'Sw4jUHn39l58', 'leFLht0XCiLk', 'g5eVBoMccKvY', 'vxIylH2XOsLi', 'uFHgiGz3xv_j', 'hG7s0rWypoDC', 'jSxfC7f2A85K', 'TtNuQ5cRW-yR', '5x7fO0eeZmy0', 'hZ2Hr-E-yhXS', 'VdQJTQIDdv9g', 'wu0psnds0dQl', 'IZ69WrltMaii', 'RqVMjm1dxT81', '_ls4NinbKW_I', 'K_I_PcsBZoNq', 'TpcoAbKGhpJ2', 'bmoLSo-3MJVX', 'nVu0T8iB8LIC', 'MrtnL8BhgKCu', 'rlPoOXSHSzv4', 'STDCkCv1gF0_', '6a6WrRqm7fDe', 'J2ZehgLnhaDq', 'zSj0zG7dvCFn', 'ypqO6geusRiF', '4mCF-X8nD05w', 'dpPZzEsykC1o']
ok=0
for i in ids:
 rq=urllib.request.Request('http://127.0.0.1:8100/files/%s/reindex'%i, data=json.dumps({'tasks':['ocr','clip']}).encode(), headers={'Content-Type':'application/json','X-Lit-Drive':'%E3%83%86%E3%82%B9%E3%83%88%E7%94%BB%E5%83%8F'}, method='POST')
 r=urllib.request.urlopen(rq, timeout=60); ok+=1
print('posted', ok)
