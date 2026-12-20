describe('Authentication screen',()=>{
 it('shows sign-in form and registration link',()=>{
  cy.visit('/login');cy.contains('Welcome back');cy.get('input[type="email"]').should('exist');cy.contains('Create an account').click();cy.contains('Start your workspace');
 });
});
