import {chromium} from 'playwright-core'
const browser=await chromium.connectOverCDP(process.env.CDP)
const page=await browser.contexts()[0].newPage()
try {
  await page.setViewportSize({width:1440,height:810})
  await page.goto('http://localhost:4173')
  const shot=name=>page.screenshot({path:`assets/${name}.png`})
  await page.waitForSelector('[data-answer]')
  await shot('challenge')
  await page.click('[data-answer="0"]')
  await shot('result')
  await page.click('#receipt')
  await shot('ladder')
  await page.keyboard.press('Escape')
  await page.locator('.data').evaluate(e=>e.scrollIntoView())
  await shot('evidence')
  await page.getByRole('button',{name:'GIGA',exact:true}).click()
  await shot('audit')
} finally {
  await page.close()
  await browser.close()
}
