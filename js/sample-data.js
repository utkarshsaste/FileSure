/* Embedded sample filings + built-in edge-case test datasets */
(function (global) {
  'use strict';

  // Exact copy of https://careers.filesure.in/public/data/filings.json
  const SAMPLE_FILINGS = {
    note: 'This company and every figure are made up.',
    company: 'Tarangini Packaging Private Limited',
    filings: [
      {
        id: 'S1001',
        form: 'Incorporation',
        filed: '2016-07-11',
        financial_year: null,
        directors: ['Meera Joshi', 'Arvind Rao'],
        capital_inr: 100000
      },
      {
        id: 'S1014',
        form: 'Accounts',
        filed: '2017-10-28',
        financial_year: '2016-17',
        unit: 'rupees',
        revenue: 1840000,
        profit: -310000
      },
      {
        id: 'S1015',
        form: 'Annual return',
        filed: '2017-11-26',
        financial_year: '2016-17',
        shareholders: 2
      },
      {
        id: 'S1042',
        form: 'Accounts',
        filed: '2018-10-30',
        financial_year: '2017-18',
        unit: 'lakhs',
        revenue: 96.4,
        profit: 4.1
      },
      {
        id: 'S1043',
        form: 'Annual return',
        filed: '2018-11-29',
        financial_year: '2017-18',
        shareholders: 2
      },
      {
        id: 'S1077',
        form: 'Share allotment',
        filed: '2019-02-15',
        financial_year: null,
        shares: 15000,
        raised_inr: 4500000
      },
      {
        id: 'S1081',
        form: 'Accounts',
        filed: '29/10/2019',
        financial_year: '2018-19',
        unit: 'lakhs',
        revenue: 214.7,
        profit: 18.2
      },
      {
        id: 'S1081',
        form: 'Accounts',
        filed: '2019-10-29',
        financial_year: '2018-19',
        unit: 'lakhs',
        revenue: 214.7,
        profit: 18.2
      },
      {
        id: 'S1102',
        form: 'Loan registered',
        filed: '2020-01-20',
        financial_year: null,
        lender: 'Sample Bank',
        amount_inr: 12000000
      },
      {
        id: 'S1129',
        form: 'Accounts',
        filed: '2021-01-12',
        financial_year: '2019-20',
        unit: 'lakhs',
        revenue: 198.3,
        profit: -22.6
      },
      {
        id: 'S1130',
        form: 'Director left',
        filed: '2020-12-02',
        financial_year: null,
        name: 'Arvind Rao'
      },
      {
        id: 'S1131',
        form: 'Director joined',
        filed: '2020-12-02',
        financial_year: null,
        name: 'Farah Khan'
      },
      {
        id: 'S1166',
        form: 'Accounts',
        filed: '2022-10-27',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 402.9,
        profit: 31.5
      },
      {
        id: 'S1171',
        form: 'Accounts',
        filed: '2022-12-15',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 412.9,
        profit: 29.8,
        note: 'Revised'
      },
      {
        id: 'S1190',
        form: 'Loan repaid',
        filed: '2019-06-30',
        financial_year: null,
        lender: 'Sample Bank',
        amount_inr: 12000000
      },
      {
        id: 'S1204',
        form: 'Accounts',
        filed: '2023-10-29',
        financial_year: '2022-23',
        unit: 'crores',
        revenue: 6.38,
        profit: 0.54
      },
      {
        id: 'S1205',
        form: 'Annual return',
        filed: '2023-11-28',
        financial_year: '2022-23',
        shareholders: 5
      },
      {
        id: 'S1239',
        form: 'Accounts',
        filed: '2024-10-30',
        financial_year: '2023-24',
        unit: 'lakhs',
        revenue: 8.91,
        profit: 0.77
      },
      {
        id: 'S1266',
        form: 'Accounts',
        filed: '2025-10-30',
        financial_year: '2024-25',
        unit: 'lakhs',
        revenue: 1124.6,
        profit: 102.3
      }
    ]
  };

  function generateLongDataset() {
    const filings = [
      {
        id: 'L1000',
        form: 'Incorporation',
        filed: '2001-04-12',
        financial_year: null,
        directors: ['Rohan Mehta', 'Kavita Nair'],
        capital_inr: 500000
      }
    ];

    let idNum = 1001;
    let rev = 120; // lakhs
    let shareholders = 2;

    for (let startYear = 2001; startYear <= 2024; startYear++) {
      const fy = startYear + '-' + String((startYear + 1) % 100).padStart(2, '0');
      const endYear = startYear + 1;

      if (startYear === 2012) {
        // Intentional missing Accounts year for stress test
        continue;
      }

      const growth = startYear % 6 === 0 ? 0.91 : 1.14 + (startYear % 4) * 0.03;
      rev = Number((rev * growth).toFixed(2));
      const margin = startYear % 6 === 0 ? -0.04 : 0.075 + (startYear % 3) * 0.012;
      const profit = Number((rev * margin).toFixed(2));

      const useCrores = startYear % 5 === 0 && rev > 300;
      const useWrongUnit = startYear === 2021; // 100x unit mismatch
      const unit = useWrongUnit ? 'lakhs' : useCrores ? 'crores' : 'lakhs';
      const displayRev = useWrongUnit ? Number((rev / 100).toFixed(2)) : useCrores ? Number((rev / 100).toFixed(2)) : rev;
      const displayProfit = useWrongUnit ? Number((profit / 100).toFixed(2)) : useCrores ? Number((profit / 100).toFixed(2)) : profit;

      filings.push({
        id: 'L' + idNum++,
        form: 'Accounts',
        filed: endYear + '-10-28',
        financial_year: fy,
        unit: unit,
        revenue: displayRev,
        profit: displayProfit
      });

      if (startYear === 2018) {
        // Duplicate with DD/MM/YYYY format
        filings.push({
          id: 'L' + (idNum - 1),
          form: 'Accounts',
          filed: '28/10/' + endYear,
          financial_year: fy,
          unit: unit,
          revenue: displayRev,
          profit: displayProfit
        });
      }

      if (startYear === 2020) {
        filings.push({
          id: 'L' + idNum++,
          form: 'Accounts',
          filed: endYear + '-12-10',
          financial_year: fy,
          unit: 'lakhs',
          revenue: Number((rev + 12.5).toFixed(2)),
          profit: Number((profit - 2.1).toFixed(2)),
          note: 'Revised'
        });
      }

      if (startYear % 2 === 0) {
        shareholders += startYear % 4 === 0 ? 1 : 0;
        filings.push({
          id: 'L' + idNum++,
          form: 'Annual return',
          filed: endYear + '-11-26',
          financial_year: fy,
          shareholders: shareholders
        });
      }

      // Add multiple governance / funding filings to reach ~240 rows
      const extraCount = 7;
      for (let j = 0; j < extraCount; j++) {
        const month = String((j % 12) + 1).padStart(2, '0');
        const day = String(Math.min(28, 5 + j * 3)).padStart(2, '0');
        if (j === 0 && startYear % 3 === 0) {
          filings.push({
            id: 'L' + idNum++,
            form: 'Share allotment',
            filed: startYear + '-' + month + '-' + day,
            financial_year: null,
            shares: 5000 + startYear,
            raised_inr: 2500000 + (startYear % 5) * 500000
          });
        } else if (j === 1 && startYear % 4 === 1) {
          filings.push({
            id: 'L' + idNum++,
            form: 'Loan registered',
            filed: startYear + '-' + month + '-' + day,
            financial_year: null,
            lender: 'Stress Test Bank',
            amount_inr: 15000000
          });
        } else if (j === 2 && startYear % 4 === 1) {
          filings.push({
            id: 'L' + idNum++,
            form: 'Loan repaid',
            filed: startYear + '-' + month + '-' + day,
            financial_year: null,
            lender: 'Stress Test Bank',
            amount_inr: 15000000
          });
        } else if (j === 3 && startYear % 5 === 2) {
          filings.push({
            id: 'L' + idNum++,
            form: 'Director joined',
            filed: startYear + '-' + month + '-' + day,
            financial_year: null,
            name: 'Director #' + (startYear - 1995)
          });
        } else {
          filings.push({
            id: 'L' + idNum++,
            form: j % 2 === 0 ? 'Board resolution' : 'Statutory notice',
            filed: startYear + '-' + month + '-' + day,
            financial_year: null,
            note: 'Routine compliance filing #' + (j + 1) + ' for ' + fy
          });
        }
      }
    }

    return {
      note: 'Synthetic stress-test dataset (' + filings.length + ' filings across 24 years).',
      company: 'Meridian Industrial Components Private Limited (Stress Test)',
      filings: filings
    };
  }

  global.FileSureSamples = {
    SAMPLE_FILINGS: SAMPLE_FILINGS,
    EMPTY_INPUT: {
      note: 'No filings available yet.',
      company: 'Empty Demo Company Private Limited',
      filings: []
    },
    INVALID_JSON_TEXT: '{\n  "company": "Broken Filing Demo",\n  "filings": [\n    { "id": "B101", "form": "Accounts", "revenue": 120, }\n  ]\n}',
    WRONG_SCHEMA: {
      title: 'Wrong JSON Structure',
      items: [1, 2, 3]
    },
    generateLongDataset: generateLongDataset
  };
})(window);
