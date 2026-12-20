describe('End-to-end workspace flow',()=>{
 it('registers, creates and completes a tenant-scoped task',()=>{
  const email=`cypress-${Date.now()}@example.test`;
  cy.visit('/register');
  cy.get('input[autocomplete="name"]').type('Test Owner');
  cy.get('input[type="email"]').type(email);
  cy.get('input[type="password"]').type('this-is-a-test-passphrase-2026');
  cy.contains('button','Create account').click();
  cy.contains('Good to see you',{timeout:12000}).should('exist');
  cy.contains('button','New task').click();
  cy.get('[role="dialog"] input').type('Verify deployment');
  cy.get('[role="dialog"] textarea').type('Test end-to-end task workflow');
  cy.contains('[role="dialog"] button','Create task').click();
  cy.contains('Verify deployment').should('exist');
  cy.get('select[aria-label="Status for Verify deployment"]').select('done');
  cy.contains('Completed').should('exist');
 });
});
