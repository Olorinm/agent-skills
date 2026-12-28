// A small real DOM change for the static example in the README.
const reviewButton = document.querySelector('[data-key="details"]')
reviewButton.textContent = 'Choose a reviewer →'
reviewButton.style.background = '#5050c4'
reviewButton.style.color = '#fff'
document.querySelector('section p').textContent = 'Who should review this change?'
const reviewer = document.querySelector('section input')
reviewer.placeholder = 'Reviewer name'
reviewer.style.width = 'min(300px, 85%)'
