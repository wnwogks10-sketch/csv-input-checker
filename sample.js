(function (root) {
  'use strict';
  const sample = {
    csv: 'id,date,quantity,amount,status\nS001,2026-12-01,2,12000,대기\nS002,2026-02-30,1,5000,완료\nS003,2026-12-02,0,3000,진행\nS003,2026-12-03,3,-200,완료\n,2026-12-04,two,1000,대기\nS005,2026-12-05,1,20.25,완료\n',
    rules: {version: 1, trim: true, allowExtraColumns: true, uniqueBy: ['id'], columns: [
      {name: 'id', required: true, type: 'text'},
      {name: 'date', required: true, type: 'date'},
      {name: 'quantity', required: true, type: 'integer', min: '1', max: '100'},
      {name: 'amount', required: true, type: 'number', min: '0'},
      {name: 'status', required: true, type: 'text', allowed: ['대기', '완료']}
    ]}
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = sample;
  else root.CheckerSample = sample;
})(typeof window !== 'undefined' ? window : globalThis);
