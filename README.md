# FileSure – Financial Filing Analysis and Company Story

FileSure is a web-based application that analyzes fictional Indian company financial filings and presents the company's financial story year by year.

It helps users understand revenue, profit, financial trends, filing history, and data-quality issues through interactive charts, summaries, and tables.

## Live Demo

https://filesure-plum-six.vercel.app/

## GitHub Repository

https://github.com/utkarshsaste/FileSure

## Features

- Year-by-year company financial overview.
- Revenue, profit, and profit-margin visualizations.
- Financial filing history and searchable records.
- Data-quality checks and anomaly detection.
- Identification of missing, duplicate, and inconsistent records.
- Raw and cleaned data comparison.
- JSON file upload and validation.
- Export cleaned data as JSON and CSV.
- Responsive layout for desktop and mobile screens.

## Technologies Used

- HTML
- CSS
- JavaScript
- JSON
- SVG Charts
- Vercel (Deployment)

## Project Structure

- `index.html` – Main application page.
- `styles.css` – Styling and responsive layout.
- `js/` – Application logic, data processing, and charts.
- `data/` – Financial filing dataset.
- `ai-chats/` – AI-assisted development conversation records.
- `filings.json` – Financial filing data.

## How to Run Locally

1. Clone this repository.
2. Open the project folder.
3. Start a local server (for example, using Python).
4. Open the local URL in your browser.

```bash
git clone https://github.com/utkarshsaste/FileSure.git
cd FileSure
python -m http.server 8765
```

Then visit `http://localhost:8765/` in your browser.

## Purpose

The goal of this project is to turn raw financial filing data into an understandable company story while identifying and explaining potential data-quality problems.
