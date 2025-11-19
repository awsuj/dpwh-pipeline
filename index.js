/********************
Last names: Calibo, Panlilio, Nono, So
Language: JavaScript
Paradigm(s): Multi-paradigm (Imperative/Procedural, Functional, Event-Driven)
********************/

import fs from "fs";
import csv from "csv-parser";
import { writeToStream } from "fast-csv";
import dayjs from "dayjs";
import _ from "lodash";
import inquirer from "inquirer";

const INPUT_FILE = "dpwh_flood_control_projects.csv";

const OUTPUT_DIR = "./reports";


// helper functions

const formatNum = (num) => {
    if (typeof num !== 'number') return num;

    return new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(num);
}

const toFloat = (val) => parseFloat(val.toString().replace(/,/g, "")) || 0;
const daysDiff = (start, end) => {
    return dayjs(end).diff(dayjs(start), "day", true) || 0;
}

let projects = [];
let rawCount = 0;
let skipped = 0;


const median = (arr) => {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function addRowNumbers(data) {
    return data.map((row, index) => ({
        No: index + 1,
        ...row
    }));
}


// csv reading

function loadData() {
    return new Promise((resolve, reject) => {
        let projects = [];
        let rawCount = 0;
        let skipped = 0;

        fs.createReadStream(INPUT_FILE).pipe(csv()).on("data", (row) => {
        rawCount++;

        if (!row.StartDate || !row.ActualCompletionDate || 
            !row.ApprovedBudgetForContract || !row.ContractCost) {
            skipped++;
            return;
        }
        
        try {
            const fundingYear = parseInt(row.FundingYear);

            if (fundingYear < 2021 || fundingYear > 2023)   
                return;

            const approved = toFloat(row.ApprovedBudgetForContract);
            const contract = toFloat(row.ContractCost);
            const costSavings = approved - contract;

            const startDate = dayjs(row.StartDate);
            const actualDate = dayjs(row.ActualCompletionDate);
            const completionDelay = daysDiff(startDate, actualDate);

            projects.push({
                Region: row.Region,
                MainIsland: row.MainIsland,
                Contractor: row.Contractor,
                FundingYear: fundingYear,
                TypeOfWork: row.TypeOfWork,
                ApprovedBudgetForContract: approved,
                ContractCost: contract,
                CostSavings: costSavings,
                CompletionDelayDays: completionDelay,
            });
        } catch (err) {
            console.error("Error parsing row:", err);
        };
        }).on("end", () => {
            console.log(`${projects.length} projects loaded`);
            console.log(`Total rows read: ${rawCount}`);
            console.log(`Rows skipped due to missing data: ${skipped}`);
            console.log(`${projects.length} projects loaded for analysis`);
            resolve(projects);
        })
        .on("error", (err) => {
            reject(err);
        })
    })
}

function generateReports(data) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    generateRegionalEfficiency(data);
    generateTopContractors(data);
    generateAnnualTrends(data);
    generateSummary(data);
}

// report 1
function generateRegionalEfficiency(data) {
    const grouped = _.groupBy(data, (r) => `${r.Region}-${r.MainIsland}`);
    const report = Object.entries(grouped).map(([keyBy, rows]) => {
        const [region, island] = keyBy.split("-");
        const totalBudget = _.sumBy(rows, "ApprovedBudgetForContract");
        const medianSavings = median(rows.map(r => r.CostSavings));
        const avgDelay = _.meanBy(rows, "CompletionDelayDays");
        const delay30 = rows.filter((r) => r.CompletionDelayDays > 30).length;
        const pctDelay = (delay30 / rows.length) * 100;
        const efficiencyScore = Math.min(100, ((medianSavings / avgDelay) * 100) || 0);

        return {
            Region: region,
            MainIsland: island,
            TotalBudget: totalBudget,
            MedianSavings: medianSavings,
            AvgDelayDays: avgDelay,
            PctDelayOver30: pctDelay,
            EfficiencyScore: efficiencyScore,
        };
    });

    const sorted = _.orderBy(report, ["EfficiencyScore"], ["desc"]);

    const formatted = sorted.map(r => ({
        ...r,
        TotalBudget: formatNum(r.TotalBudget),
        MedianSavings: formatNum(r.MedianSavings),
        AvgDelayDays: formatNum(r.AvgDelayDays),
        PctDelayOver30: formatNum(r.PctDelayOver30),
        EfficiencyScore: r.EfficiencyScore.toFixed(2),
    }));

    // print preview
    console.log("\n--- [Report 1: Regional Efficiency] ---");
    console.table(formatted.slice(0, 3));

    saveCSV(addRowNumbers(formatted), "report1_regional_efficiency.csv");
}

// report 2
function generateTopContractors(data) {
    const grouped = _.groupBy(data, "Contractor");
    const report = Object.entries(grouped).map(([contractor, rows]) => {
        const totalCost = _.sumBy(rows, "ContractCost");
        const numProjects = rows.length;
        const avgDelay = _.meanBy(rows, "CompletionDelayDays");
        const totalSavings = _.sumBy(rows, "CostSavings");
        const reliability = Math.min(100, (1 - avgDelay / 90) * (totalSavings / totalCost) * 100);
        const riskFlag = reliability < 50 ? "High Risk" : "";

        return {
            Contractor: contractor,
            NumProjects: numProjects,
            TotalContractCost: totalCost,
            AvgDelayDays: avgDelay,
            TotalSavings: totalSavings,
            ReliabilityIndex: reliability,
            RiskFlag: riskFlag,
        };
    }).filter((r) => r.NumProjects >= 5);

    const sorted = _.orderBy(report, ["TotalContractCost"], ["desc"]).slice(0, 15);

    const formatted = sorted.map(r => ({
        ...r,
        TotalContractCost: formatNum(r.TotalContractCost),
        AvgDelayDays: formatNum(r.AvgDelayDays),
        TotalSavings: formatNum(r.TotalSavings),
        ReliabilityIndex: formatNum(r.ReliabilityIndex),
    }));

    // print preview
    console.log("\n--- [Report 2: Top Contractors] ---");
    console.table(formatted.slice(0, 3));

    saveCSV(addRowNumbers(formatted), "report2_contractor_ranking.csv");
}

// report 3
function generateAnnualTrends(data) {
    const grouped = _.groupBy(data, (r) => `${r.FundingYear}-${r.TypeOfWork}`);

    const baseline = _.groupBy(data.filter(r => r.FundingYear === 2021), "TypeOfWork");
    const baselineAvg = Object.fromEntries(
        Object.entries(baseline).map(([type, rows]) => [
            type,
            _.meanBy(rows, "CostSavings")
        ])
    );

    const groupedByType = _.groupBy(data, "TypeOfWork");
    const report = [];

    for (const [type, rows] of Object.entries(groupedByType)) {
        const byYear = _.groupBy(rows, "FundingYear");

        let prevAvgSavings = null;

        for (const year of [2021, 2022, 2023]) {
            if (byYear[year]) {
                const yearRows = byYear[year];
                const avgSavings = _.meanBy(yearRows, "CostSavings");
                const overruns = yearRows.filter((r) => r.CostSavings < 0).length;
                const overrunRate = (overruns / yearRows.length) * 100;

                // proper YoY computation
                let yoyChange = 0;
                if (prevAvgSavings !== null && prevAvgSavings !== 0) {
                    yoyChange = ((avgSavings = prevAvgSavings) / Math.abs(prevAvgSavings)) * 100;
                } else if (prevAvgSavings === 0 && avgSavings !== 0){
                    yoyChange = 100;
                } 


                report.push({
                    FundingYear: parseInt(year),
                    TypeOfWork: type,
                    TotalProjects: yearRows.length,
                    AvgSavings: avgSavings,
                    OverrunRate: overrunRate,
                    YoYChangePct: yoyChange,
                });
            } else {
                prevAvgSavings = null;
            }
        }
    }

    /*
    const report = Object.entries(grouped).map(([key, rows]) => {
        const [year, type] = key.split("-");
        const avgSavings = _.meanBy(rows, "CostSavings");
        const overruns = rows.filter((r) => r.CostSavings < 0).length;
        const overrunRate = (overruns / rows.length) * 100;

        return {
            FundingYear: parseInt(year),
            TypeOfWork: type,
            TotalProjects: rows.length,
            AvgSavings: avgSavings,
            OverrunRate: overrunRate,
        };
    });
    */

    const sorted = _.orderBy(report, ["FundingYear", "AvgSavings"], ["asc", "desc"]);

    const formatted = sorted.map(r => ({
        ...r,
        AvgSavings: formatNum(r.AvgSavings),
        OverrunRate: formatNum(r.OverrunRate),
    }));

    // print preview
    console.log("\n--- [Report 3: Annual Trends] ---");
    console.table(formatted.slice(0, 3));
    
    saveCSV(addRowNumbers(formatted), "report3_annual_trends.csv");

}

// summary

function generateSummary(data) {
    const summary = {
        TotalProjects: data.length,
        TotalContractors: _.uniq(data.map((r) => r.Contractor)).length,
        TotalRegions: _.uniq(data.map((r) => r.Region)).length,
        GlobalAvgDelay: _.meanBy(data, "CompletionDelayDays").toFixed(2),
        TotalSavings: _.sumBy(data, "CostSavings").toFixed(2),
    };
    fs.writeFileSync(`${OUTPUT_DIR}/summary.json`, JSON.stringify(summary, null, 2));

    // print preview
    console.log("\n--- [Summary] ---");
    console.log(JSON.stringify(summary, null, 2));

    console.log(`Successfully saved summary.json`);
}

function saveCSV(data, filename) {
    const ws = fs.createWriteStream(`${OUTPUT_DIR}/${filename}`);
    writeToStream(ws, data, { headers: true})
        .on("error", (err) =>(`Error writing ${filename}`, err))
        .on("finish", () => console.log(`Successfully saved ${filename}`));
}

// cli-based ui

let loadedData = null;
let dataLoaded = false;

async function main() {
    console.log("Welcome to the DPWH Project Pipeline!");
    console.log("-------------------------------------");


    while (true) {
        const { action } = await inquirer.prompt([
            {
                type: "list",
                name: "action",
                message: "What would you like to do?",
                choices: [
                    {
                        name: "[1] Load the file",
                        value: "1"
                    },
                    {
                        name: "[2] Generate Reports",
                        value: "2",
                        disabled: !dataLoaded ? "Please load the file first" : false
                    },
                    new inquirer.Separator(),
                    {
                        name: "Exit",
                        value: "exit"
                    }
                ]
            }
        ]);

        switch(action) {
            case "1":
                console.log("\nLoading project data...");
                try {
                    loadedData = await loadData();
                    dataLoaded = true;
                    console.log("Data loaded successfully.");
                    fs.mkdirSync(OUTPUT_DIR, { recursive: true});
                } catch (err) {
                    console.error("Failed to load data: ", err);
                    dataLoaded = false;
                }
                break;
            case "2":
                if (dataLoaded) {
                    console.log("\nGenerating all reports...");
                    generateReports(loadedData);
                    console.log("All reports generated successfully!");
                }
                break;
            case "exit":
                console.log("Goodbye!");
                return;
        }
        console.log("\n");
    }
}

main();

